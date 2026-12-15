/// <reference types="node" />
// Finds yt-dlp for the dev-only YouTube helper, fetching it when the machine has none.
// Order: yt-dlp on PATH, else DoJo's own copy in .cache/yt-dlp/, else download the official
// build for this OS from yt-dlp's GitHub releases (checked against its SHA2-256SUMS).
// On a Mac and on Windows (x64) that's the unpacked "onedir" build: the one-file build unpacks itself
// on every run, which took 15–20 s per run on a Mac, before every listing and every track download.
// DoJo's own copy is renewed once a week (a fresh download for the unpacked build, `yt-dlp -U` for
// the one-file build), since YouTube changes often.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const RELEASES = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';
/** DoJo's own copy is updated when it is older than this. */
export const UPDATE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** The yt-dlp release file for this OS and CPU, or null when there is no standalone build. */
export function assetFor(platform: string, arch: string): string | null {
  if (platform === 'darwin') return 'yt-dlp_macos'; // universal: Intel and Apple silicon
  if (platform === 'win32') {
    if (arch === 'x64') return 'yt-dlp.exe';
    if (arch === 'arm64') return 'yt-dlp_arm64.exe';
    if (arch === 'ia32') return 'yt-dlp_x86.exe';
    return null;
  }
  if (platform === 'linux') {
    if (arch === 'x64') return 'yt-dlp_linux';
    if (arch === 'arm64') return 'yt-dlp_linux_aarch64';
    return null;
  }
  return null;
}

/** The unpacked ("onedir") build for this OS and CPU: its zip and the program in it; null where there is none. */
export function bundleFor(platform: string, arch: string): { zip: string; exe: string } | null {
  if (platform === 'darwin') return { zip: 'yt-dlp_macos.zip', exe: 'yt-dlp_macos' }; // universal
  if (platform === 'win32' && arch === 'x64') return { zip: 'yt-dlp_win.zip', exe: 'yt-dlp.exe' };
  return null;
}

/** Unpacks a zip into a folder, with the OS's own tool (ditto on a Mac, tar on Windows 10+). */
export type Unpack = (zip: string, into: string) => Promise<void>;

function runTool(cmd: string, args: string[]): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn(cmd, args, { stdio: 'ignore' });
    child.on('error', fail);
    child.on('close', (code) => (code === 0 ? done() : fail(new Error(`${cmd} exited with ${code}`))));
  });
}

export function unpackFor(platform: string): Unpack | null {
  if (platform === 'darwin') return (zip, into) => runTool('/usr/bin/ditto', ['-x', '-k', zip, into]);
  // Windows' own bsdtar reads zips; a GNU tar earlier on PATH (Git's) wouldn't.
  if (platform === 'win32') {
    const tar = process.env.SystemRoot ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
    return (zip, into) => runTool(tar, ['-xf', zip, '-C', into]);
  }
  return null;
}

/** The SHA-256 listed for `asset` in a SHA2-256SUMS file. */
export function checksumFor(sums: string, asset: string): string | null {
  for (const line of sums.split('\n')) {
    const [hash, name] = line.trim().split(/\s+\*?/);
    if (name === asset && /^[0-9a-f]{64}$/i.test(hash ?? '')) return hash.toLowerCase();
  }
  return null;
}

/** Runs `bin --version`; true when it answers. */
export function answers(bin: string): Promise<boolean> {
  return new Promise((done) => {
    const child = spawn(bin, ['--version'], { stdio: 'ignore' });
    child.on('error', () => done(false));
    child.on('close', (code) => done(code === 0));
  });
}

export interface EnsureOptions {
  /** Where DoJo keeps its own copy. */
  dir?: string;
  platform?: string;
  arch?: string;
  fetch?: typeof globalThis.fetch;
  log?: (message: string) => void;
  /** Checks a binary works; default runs `--version`. */
  check?: (bin: string) => Promise<boolean>;
  /** Updates DoJo's own copy in the background; default runs `-U` (one-file) or fetches it again (unpacked). */
  update?: (bin: string) => void;
  /** Unpacks the onedir build's zip; default the OS's own tool, none on Linux (the one-file build is used). */
  unpack?: Unpack | null;
  now?: () => number;
}

function selfUpdate(bin: string, log: (m: string) => void): void {
  const child = spawn(bin, ['-U'], { stdio: 'ignore' });
  child.on('error', () => {});
  child.on('close', (code) => {
    if (code !== 0) return;
    const now = new Date();
    try {
      utimesSync(bin, now, now); // "already up to date" leaves the file alone; wait another week
    } catch {
      /* the next start tries again */
    }
    log('  yt-dlp is up to date');
  });
}

async function download(url: string, fetchFn: typeof globalThis.fetch): Promise<Buffer> {
  const res = await fetchFn(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function verified(asset: string, fetchFn: typeof globalThis.fetch): Promise<Buffer> {
  const [file, sums] = await Promise.all([
    download(`${RELEASES}/${asset}`, fetchFn),
    download(`${RELEASES}/SHA2-256SUMS`, fetchFn).then((b) => b.toString('utf8')),
  ]);
  const expected = checksumFor(sums, asset);
  const actual = createHash('sha256').update(file).digest('hex');
  if (!expected || expected !== actual) throw new Error("the downloaded yt-dlp didn't match its checksum");
  return file;
}

/** Marks when the unpacked build was fetched (its files keep the release's dates). */
const FETCHED = '.fetched';

/** Downloads, checks and unpacks the onedir build into `home`, replacing what was there. */
async function fetchBundle(
  home: string,
  bundle: { zip: string; exe: string },
  unpack: Unpack,
  fetchFn: typeof globalThis.fetch,
): Promise<string> {
  const file = await verified(bundle.zip, fetchFn);
  const parent = resolve(home, '..');
  mkdirSync(parent, { recursive: true });
  const stamp = `${process.pid}-${Date.now()}`;
  const zip = join(parent, `${bundle.zip}.${stamp}`);
  const fresh = `${home}.${stamp}`;
  try {
    writeFileSync(zip, file);
    mkdirSync(fresh, { recursive: true });
    await unpack(zip, fresh);
    const exe = join(fresh, bundle.exe);
    if (!existsSync(exe)) throw new Error(`${bundle.zip} has no ${bundle.exe}`);
    chmodSync(exe, 0o755);
    writeFileSync(join(fresh, FETCHED), '');
    rmSync(home, { recursive: true, force: true });
    renameSync(fresh, home);
    return join(home, bundle.exe);
  } finally {
    rmSync(zip, { force: true });
    rmSync(fresh, { recursive: true, force: true });
  }
}

/** The yt-dlp to run: the one on PATH, DoJo's own copy, or a freshly downloaded one. */
export async function ensureYtDlp({
  dir = resolve('.cache/yt-dlp'),
  platform = process.platform,
  arch = process.arch,
  fetch: fetchFn = globalThis.fetch,
  log = () => {},
  check = answers,
  update,
  unpack = unpackFor(platform),
  now = Date.now,
}: EnsureOptions = {}): Promise<string> {
  if (await check('yt-dlp')) return 'yt-dlp';

  const bundle = bundleFor(platform, arch);
  if (bundle && unpack) {
    const home = join(dir, 'onedir');
    const exe = join(home, bundle.exe);
    if (existsSync(exe) && (await check(exe))) {
      let fetchedAt = 0;
      try {
        fetchedAt = statSync(join(home, FETCHED)).mtimeMs;
      } catch {
        /* no mark: renew it */
      }
      if (now() - fetchedAt > UPDATE_AFTER_MS) {
        const renew =
          update ??
          (() => {
            fetchBundle(home, bundle, unpack, fetchFn).then(
              () => log('  yt-dlp is up to date'),
              () => {}, // in use or offline: the next start tries again
            );
          });
        renew(exe);
      }
      return exe;
    }
    try {
      log(`  Downloading yt-dlp (${bundle.zip}) for the YouTube helper…`);
      const fetched = await fetchBundle(home, bundle, unpack, fetchFn);
      if (await check(fetched)) {
        log(`  yt-dlp ready (${fetched})`);
        return fetched;
      }
    } catch (err) {
      log(`  The unpacked yt-dlp didn't work (${err instanceof Error ? err.message : String(err)}); using the one-file build`);
    }
  }

  const asset = assetFor(platform, arch);
  if (!asset) throw new Error(`there is no ready-made yt-dlp for ${platform} ${arch}`);
  const bin = join(dir, platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');

  if (existsSync(bin) && (await check(bin))) {
    if (now() - statSync(bin).mtimeMs > UPDATE_AFTER_MS) (update ?? ((b) => selfUpdate(b, log)))(bin);
    return bin;
  }

  log(`  Downloading yt-dlp (${asset}) for the YouTube helper…`);
  const file = await verified(asset, fetchFn);

  mkdirSync(dir, { recursive: true });
  const tmp = `${bin}.download`;
  try {
    writeFileSync(tmp, file);
    chmodSync(tmp, 0o755);
    renameSync(tmp, bin);
  } finally {
    rmSync(tmp, { force: true });
  }
  if (!(await check(bin))) throw new Error("the downloaded yt-dlp doesn't run on this machine");
  log(`  yt-dlp ready (${bin})`);
  return bin;
}
