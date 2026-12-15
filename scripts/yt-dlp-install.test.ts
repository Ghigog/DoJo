// @vitest-environment node
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { assetFor, bundleFor, checksumFor, ensureYtDlp, UPDATE_AFTER_MS } from './yt-dlp-install';
import { mkdirSync } from 'node:fs';

const BODY = Buffer.from('#!/bin/sh\necho 2026.12.06\n');
const SHA = createHash('sha256').update(BODY).digest('hex');

function fakeFetch(sums = `${SHA}  yt-dlp_macos\n${'0'.repeat(64)}  yt-dlp_linux\n`) {
  return vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    if (u.endsWith('/SHA2-256SUMS')) return new Response(sums);
    if (u.endsWith('/yt-dlp_macos') || u.endsWith('/yt-dlp_linux')) return new Response(BODY);
    return new Response('nope', { status: 404 });
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe('assetFor', () => {
  it('picks the standalone build for each OS', () => {
    expect(assetFor('darwin', 'arm64')).toBe('yt-dlp_macos');
    expect(assetFor('darwin', 'x64')).toBe('yt-dlp_macos');
    expect(assetFor('win32', 'x64')).toBe('yt-dlp.exe');
    expect(assetFor('win32', 'arm64')).toBe('yt-dlp_arm64.exe');
    expect(assetFor('linux', 'x64')).toBe('yt-dlp_linux');
    expect(assetFor('linux', 'arm64')).toBe('yt-dlp_linux_aarch64');
    expect(assetFor('freebsd', 'x64')).toBeNull();
  });
});

describe('bundleFor', () => {
  it('picks the unpacked build on a Mac and Windows x64 only', () => {
    expect(bundleFor('darwin', 'arm64')).toEqual({ zip: 'yt-dlp_macos.zip', exe: 'yt-dlp_macos' });
    expect(bundleFor('win32', 'x64')).toEqual({ zip: 'yt-dlp_win.zip', exe: 'yt-dlp.exe' });
    expect(bundleFor('win32', 'arm64')).toBeNull();
    expect(bundleFor('linux', 'x64')).toBeNull();
  });
});

describe('checksumFor', () => {
  it('reads the hash for one file', () => {
    expect(checksumFor(`${SHA}  yt-dlp_macos\n${'a'.repeat(64)}  yt-dlp_macos.zip\n`, 'yt-dlp_macos')).toBe(SHA);
    expect(checksumFor(`${SHA}  yt-dlp_macos\n`, 'yt-dlp.exe')).toBeNull();
  });
});

describe('ensureYtDlp', () => {
  const opts = (dir: string, extra: Partial<Parameters<typeof ensureYtDlp>[0]> = {}) => ({
    dir,
    platform: 'darwin',
    arch: 'arm64',
    check: async (bin: string) => bin !== 'yt-dlp' && existsSync(bin),
    unpack: null, // the one-file build, unless a test unpacks
    ...extra,
  });

  it('uses yt-dlp on PATH when there is one', async () => {
    const fetch = fakeFetch();
    const bin = await ensureYtDlp(opts(mkdtempSync(join(tmpdir(), 'ytdlp-')), { fetch, check: async () => true }));
    expect(bin).toBe('yt-dlp');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('downloads, verifies and keeps a copy, then reuses it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ytdlp-'));
    const fetch = fakeFetch();
    const bin = await ensureYtDlp(opts(dir, { fetch }));
    expect(bin).toBe(join(dir, 'yt-dlp'));
    expect(readFileSync(bin)).toEqual(BODY);
    expect(statSync(bin).mode & 0o111).not.toBe(0);
    expect(fetch).toHaveBeenCalledTimes(2);

    const again = fakeFetch();
    expect(await ensureYtDlp(opts(dir, { fetch: again }))).toBe(bin);
    expect(again).not.toHaveBeenCalled();
  });

  it('refuses a download that fails its checksum', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ytdlp-'));
    await expect(ensureYtDlp(opts(dir, { platform: 'linux', arch: 'x64', fetch: fakeFetch() }))).rejects.toThrow(
      /checksum/,
    );
    expect(existsSync(join(dir, 'yt-dlp'))).toBe(false);
  });

  it('updates its own copy once it is a week old', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ytdlp-'));
    const bin = join(dir, 'yt-dlp');
    writeFileSync(bin, BODY);
    const update = vi.fn();
    await ensureYtDlp(opts(dir, { update, fetch: fakeFetch() }));
    expect(update).not.toHaveBeenCalled();
    const old = new Date(Date.now() - UPDATE_AFTER_MS - 1000);
    utimesSync(bin, old, old);
    await ensureYtDlp(opts(dir, { update, fetch: fakeFetch() }));
    expect(update).toHaveBeenCalledWith(bin);
  });

  it('says so when this OS has no ready-made build', async () => {
    await expect(ensureYtDlp(opts(mkdtempSync(join(tmpdir(), 'ytdlp-')), { platform: 'aix' }))).rejects.toThrow(
      /no ready-made/,
    );
  });

  describe('the unpacked build', () => {
    const ZIP = Buffer.from('zip bytes');
    const ZIP_SHA = createHash('sha256').update(ZIP).digest('hex');
    const zipFetch = (sums = `${ZIP_SHA}  yt-dlp_macos.zip\n${SHA}  yt-dlp_macos\n`) =>
      vi.fn(async (url: string | URL | Request) => {
        const u = String(url);
        if (u.endsWith('/SHA2-256SUMS')) return new Response(sums);
        if (u.endsWith('/yt-dlp_macos.zip')) return new Response(ZIP);
        if (u.endsWith('/yt-dlp_macos')) return new Response(BODY);
        return new Response('nope', { status: 404 });
      }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
    const unpack = vi.fn(async (zip: string, into: string) => {
      expect(readFileSync(zip)).toEqual(ZIP);
      mkdirSync(join(into, '_internal'), { recursive: true });
      writeFileSync(join(into, 'yt-dlp_macos'), BODY);
    });

    it('downloads, checks and unpacks it, then reuses it', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'ytdlp-'));
      const bin = await ensureYtDlp(opts(dir, { fetch: zipFetch(), unpack }));
      expect(bin).toBe(join(dir, 'onedir', 'yt-dlp_macos'));
      expect(existsSync(join(dir, 'onedir', '_internal'))).toBe(true);
      expect(statSync(bin).mode & 0o111).not.toBe(0);
      const again = zipFetch();
      const update = vi.fn();
      expect(await ensureYtDlp(opts(dir, { fetch: again, unpack, update }))).toBe(bin);
      expect(again).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    });

    it('renews it once it was fetched a week ago', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'ytdlp-'));
      const bin = await ensureYtDlp(opts(dir, { fetch: zipFetch(), unpack }));
      const update = vi.fn();
      await ensureYtDlp(opts(dir, { unpack, update, now: () => Date.now() + UPDATE_AFTER_MS + 1000 }));
      expect(update).toHaveBeenCalledWith(bin);
    });

    it('falls back to the one-file build when the zip fails its checksum', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'ytdlp-'));
      const bin = await ensureYtDlp(opts(dir, { fetch: zipFetch(`${'0'.repeat(64)}  yt-dlp_macos.zip\n${SHA}  yt-dlp_macos\n`), unpack }));
      expect(bin).toBe(join(dir, 'yt-dlp'));
      expect(existsSync(join(dir, 'onedir'))).toBe(false);
    });
  });
});
