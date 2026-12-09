/// <reference types="node" />
// Finds yt-dlp for the dev-only YouTube helper, fetching it when the machine has none.
// Order: yt-dlp on PATH, else DoJo's own copy in .cache/yt-dlp/, else download the official
// standalone build for this OS from yt-dlp's GitHub releases (checked against its SHA2-256SUMS).
// DoJo's own copy updates itself (yt-dlp -U) once a week, since YouTube changes often.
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
  /** Updates DoJo's own copy in the background; default runs `-U`. */
  update?: (bin: string) => void;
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

/** The yt-dlp to run: the one on PATH, DoJo's own copy, or a freshly downloaded one. */
export async function ensureYtDlp({
  dir = resolve('.cache/yt-dlp'),
  platform = process.platform,
  arch = process.arch,
  fetch: fetchFn = globalThis.fetch,
  log = () => {},
  check = answers,
  update,
  now = Date.now,
}: EnsureOptions = {}): Promise<string> {
  if (await check('yt-dlp')) return 'yt-dlp';

  const asset = assetFor(platform, arch);
  if (!asset) throw new Error(`there is no ready-made yt-dlp for ${platform} ${arch}`);
  const bin = join(dir, platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');

  if (existsSync(bin) && (await check(bin))) {
    if (now() - statSync(bin).mtimeMs > UPDATE_AFTER_MS) (update ?? ((b) => selfUpdate(b, log)))(bin);
    return bin;
  }

  log(`  Downloading yt-dlp (${asset}) for the YouTube helper…`);
  const [file, sums] = await Promise.all([
    download(`${RELEASES}/${asset}`, fetchFn),
    download(`${RELEASES}/SHA2-256SUMS`, fetchFn).then((b) => b.toString('utf8')),
  ]);
  const expected = checksumFor(sums, asset);
  const actual = createHash('sha256').update(file).digest('hex');
  if (!expected || expected !== actual) throw new Error("the downloaded yt-dlp didn't match its checksum");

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
