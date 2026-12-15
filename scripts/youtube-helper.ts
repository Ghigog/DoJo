/// <reference types="node" />
// Dev-only YouTube helper: a Vite dev-server route that runs yt-dlp on this machine and
// hands the audio to the browser, so a YouTube video loads into a deck like any track.
// Private use only: it is on by default in `npm run dev` (DOJO_YOUTUBE=0 turns it off), and
// `apply: 'serve'` keeps it out of `vite build`, so the deployed site never has it.
// Uses yt-dlp on PATH, else downloads its own copy on first start (scripts/yt-dlp-install.ts).
import { spawn } from 'node:child_process';
import { createReadStream, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { ensureYtDlp } from './yt-dlp-install.ts';
import { MAX_TRACK_SECONDS, tooLong } from '../src/library/track-limit.ts';
import { HELPER_HEADER, MIX_ENTRIES, PLAYLIST_ID, VIDEO_ID, isMix, playlistUrl } from '../src/cloud/youtube/links.ts';

export const YOUTUBE_FLAG_ENV = 'DOJO_YOUTUBE';
/** The browser yt-dlp borrows YouTube cookies from (`--cookies-from-browser`), e.g. chrome, firefox, safari. */
export const YOUTUBE_COOKIES_ENV = 'DOJO_YOUTUBE_COOKIES';
/** After YouTube's bot check, downloads wait this long, so the crate's background reads don't make it worse. */
export const BOT_CHECK_PAUSE_MS = 10 * 60 * 1000;
/** Playlists longer than this are cut (each track is fetched once for its BPM). */
export const MAX_PLAYLIST_ENTRIES = 300;
/** Longer videos (and live streams) are left out of listings and refused: no tracks over 15 minutes (Nico). */
export const MAX_SECONDS = MAX_TRACK_SECONDS;
/** Sent with the helper's own page reads, so YouTube serves its usual desktop page. */
/** The web client version YouTube's JSON API is asked as, unless the page names its own. */
const INNERTUBE_VERSION = '2.20261201.01.00';
/** yt-dlp downloads the crates' background BPM reads may run at once (a deck's load never waits). */
export const BACKGROUND_DOWNLOADS = 2;
/** Wait before the last try at a page that came back without its tracks. */
const PAGE_RETRY_MS = 1000;

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface HelperEntry {
  id: string;
  title: string;
  duration: number | null;
  /** yt-dlp's artist (YouTube Music), when it has one. */
  artist?: string;
  /** The uploading channel, for an artist when the title doesn't name one. */
  channel?: string;
}

export interface HelperListing {
  title: string;
  entries: HelperEntry[];
}

export class HelperError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const NOT_INSTALLED =
  "yt-dlp isn't installed. Install it (brew install yt-dlp, or pipx install yt-dlp), then restart npm run dev.";
const couldNotFetch = (reason: string) =>
  `DoJo couldn't download yt-dlp (${reason}). Check your connection and try again, or install it yourself (brew install yt-dlp, or pipx install yt-dlp).`;

/** Same-origin requests from DoJo only: the custom header forces a preflight on any cross-site request. */
export function isAllowedRequest(method: string | undefined, headers: IncomingHttpHeaders): boolean {
  if (method !== 'GET') return false;
  if (headers[HELPER_HEADER] !== '1') return false;
  const site = headers['sec-fetch-site'];
  return site === undefined || site === 'same-origin';
}

type RawEntry = {
  id?: unknown;
  title?: unknown;
  duration?: unknown;
  is_live?: unknown;
  live_status?: unknown;
  artist?: unknown;
  creator?: unknown;
  channel?: unknown;
  uploader?: unknown;
};

const text = (...values: unknown[]): string | undefined => {
  for (const v of values) if (typeof v === 'string' && v.trim()) return v.trim();
  return undefined;
};
const UNAVAILABLE = /^\[(private|deleted|unavailable)/i;

/** A Mix's seed video ("RD<id>", "RDAMVM<id>"), or null for any other playlist. */
export function mixSeed(playlistId: string): string | null {
  const seed = playlistId.slice(-11);
  return isMix(playlistId) && playlistId.length >= 13 && VIDEO_ID.test(seed) ? seed : null;
}

/** The JSON object assigned to `name` in a page's script (`ytInitialData = {...};`), or null. */
export function scriptJson(html: string, name: string): unknown {
  // `var ytInitialData = {` or `window["ytInitialData"] = {`: YouTube serves both.
  const at = html.search(new RegExp(`${name}["'\\]]*\\s*=\\s*\\{`));
  if (at < 0) return null;
  const start = html.indexOf('{', at);
  let depth = 0;
  let inString = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try {
        return JSON.parse(html.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

const runsText = (v: unknown): string | undefined => {
  if (!v || typeof v !== 'object') return undefined;
  const o = v as { simpleText?: unknown; runs?: { text?: unknown }[] };
  if (typeof o.simpleText === 'string') return o.simpleText;
  if (Array.isArray(o.runs)) return o.runs.map((r) => (typeof r?.text === 'string' ? r.text : '')).join('') || undefined;
  return undefined;
};

/** "3:45" or "1:02:03" in seconds, or null. */
const clockSeconds = (t: string | undefined): number | null => {
  if (!t || !/^\d+(:\d{1,2}){1,2}$/.test(t)) return null;
  return t.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
};

type Json = Record<string, unknown>;
/** The value at a dotted path (numbers index arrays), or undefined. */
const at = (v: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Json)[k] : undefined), v);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/**
 * A Mix as its watch page lists it (the side panel's playlist in `ytInitialData`): what yt-dlp
 * reads too, but one plain request, with no yt-dlp start-up. Null when the page has no playlist.
 */
export function mixFromWatchPage(html: string): HelperListing | null {
  return mixFromData(scriptJson(html, 'ytInitialData'));
}

/** The first object under `v` (itself included) that carries a video id, or undefined. */
function findVideo(v: unknown, depth = 0): Json | undefined {
  if (!v || typeof v !== 'object' || depth > 6) return undefined;
  const o = v as Json;
  if (typeof o.videoId === 'string') return o;
  for (const child of Object.values(o)) {
    const found = findVideo(child, depth + 1);
    if (found) return found;
  }
  return undefined;
}

/**
 * A Mix from watch-page data: the page's `ytInitialData`, or the same shape from YouTube's
 * `next` API. Items are `playlistPanelVideoRenderer`; any other item that carries a video id is
 * read the same way, so a renamed renderer doesn't lose the Mix.
 */
export function mixFromData(data: unknown): HelperListing | null {
  const playlist = at(data, 'contents.twoColumnWatchNextResults.playlist.playlist') as Json | undefined;
  if (!playlist || !Array.isArray(playlist.contents)) return null;
  const entries: HelperEntry[] = [];
  for (const item of playlist.contents as Json[]) {
    if (!item || typeof item !== 'object' || item.automixPreviewVideoRenderer) continue;
    const r = (item.playlistPanelVideoRenderer as Json | undefined) ?? findVideo(item);
    if (!r || r.unplayableText) continue;
    const entry = entryFromInfo({
      id: r.videoId,
      title: runsText(r.title) ?? str(at(r, 'title.content')),
      duration: clockSeconds(runsText(r.lengthText)),
      channel: runsText(r.shortBylineText) ?? runsText(r.longBylineText),
    });
    if (entry) entries.push(entry);
  }
  if (!entries.length) return null;
  return { title: runsText(playlist.title) ?? text(playlist.title) ?? 'YouTube Mix', entries };
}

/** A plain playlist's first page, as its /playlist page lists it; `more` when YouTube has another page. */
export interface PagePlaylist extends HelperListing {
  more: boolean;
}


/**
 * A plain playlist read from its /playlist page (`ytInitialData`): the first 100 tracks, what
 * yt-dlp reads too, but one plain request with no yt-dlp start-up. Items are `lockupViewModel`
 * (2026) or the older `playlistVideoRenderer`. Null when the page has no list.
 */
export function playlistFromPage(html: string): PagePlaylist | null {
  return playlistFromData(scriptJson(html, 'ytInitialData'));
}

/** A plain playlist from its page's `ytInitialData`, or the same shape from YouTube's `browse` API. */
export function playlistFromData(data: unknown): PagePlaylist | null {
  const list =
    at(data, 'contents.twoColumnBrowseResultsRenderer.tabs.0.tabRenderer.content.sectionListRenderer.contents.0.itemSectionRenderer.contents') ??
    null;
  if (!Array.isArray(list)) return null;
  // The older layout wraps the items in one playlistVideoListRenderer.
  const items = (list.length === 1 && Array.isArray(at(list[0], 'playlistVideoListRenderer.contents'))
    ? (at(list[0], 'playlistVideoListRenderer.contents') as unknown[])
    : list) as Json[];
  const entries: HelperEntry[] = [];
  let more = false;
  for (const item of items) {
    if (item?.continuationItemViewModel || item?.continuationItemRenderer) {
      more = true;
      continue;
    }
    const lockup = item?.lockupViewModel;
    const old = item?.playlistVideoRenderer as Json | undefined;
    let entry: HelperEntry | null = null;
    if (lockup) {
      const type = at(lockup, 'contentType');
      if (type !== undefined && type !== 'LOCKUP_CONTENT_TYPE_VIDEO') continue;
      const meta = at(lockup, 'metadata.lockupMetadataViewModel');
      entry = entryFromInfo({
        id: at(lockup, 'contentId'),
        title: str(at(meta, 'title.content')),
        duration: clockSeconds(
          str(at(lockup, 'contentImage.thumbnailViewModel.overlays.0.thumbnailBottomOverlayViewModel.badges.0.thumbnailBadgeViewModel.text')),
        ),
        channel: str(at(meta, 'metadata.contentMetadataViewModel.metadataRows.0.metadataParts.0.text.content')),
      });
    } else if (old) {
      if (old.isPlayable === false) continue;
      entry = entryFromInfo({
        id: old.videoId,
        title: runsText(old.title),
        duration: Number(old.lengthSeconds) || clockSeconds(runsText(old.lengthText)),
        channel: runsText(old.shortBylineText),
      });
    }
    if (entry) entries.push(entry);
  }
  if (!entries.length) return null;
  const title =
    str(at(data, 'metadata.playlistMetadataRenderer.title')) ??
    runsText(at(data, 'header.pageHeaderRenderer.pageTitle')) ??
    str(at(data, 'header.pageHeaderRenderer.pageTitle')) ??
    'YouTube';
  return { title, entries, more };
}

/** One playable entry of a listing, or null (private, deleted, live). */
export function entryFromInfo(e: RawEntry): HelperEntry | null {
  if (typeof e.id !== 'string' || !VIDEO_ID.test(e.id)) return null;
  const title = typeof e.title === 'string' && e.title.trim() ? e.title.trim() : e.id;
  if (UNAVAILABLE.test(title)) return null;
  if (e.is_live === true || e.live_status === 'is_live' || e.live_status === 'is_upcoming') return null;
  const duration = typeof e.duration === 'number' && e.duration > 0 ? e.duration : null;
  if (tooLong(duration)) return null; // an hour-long mix in a playlist stays out of the crate
  const artist = text(e.artist, e.creator);
  const channel = text(e.channel, e.uploader);
  return { id: e.id, title, duration, ...(artist ? { artist } : {}), ...(channel ? { channel } : {}) };
}

/** yt-dlp's `-J` output (a video, or a `--flat-playlist` playlist) as a listing. */
export function listingFromInfo(info: RawEntry & { entries?: unknown }): HelperListing {
  const toEntry = entryFromInfo;
  const title = typeof info.title === 'string' && info.title.trim() ? info.title.trim() : 'YouTube';
  if (Array.isArray(info.entries)) {
    const entries = (info.entries as RawEntry[])
      .map((e) => (e && typeof e === 'object' ? toEntry(e) : null))
      .filter((e): e is HelperEntry => e !== null);
    return { title, entries };
  }
  if (info.is_live === true || info.live_status === 'is_live' || info.live_status === 'is_upcoming') {
    throw new HelperError(422, "Live streams aren't supported yet. Try a regular video.");
  }
  const entry = toEntry(info);
  return { title, entries: entry ? [entry] : [] };
}

/** YouTube's "Sign in to confirm you're not a bot" check, which yt-dlp can only pass with cookies. */
export const isBotCheck = (stderr: string): boolean => /confirm you.{0,3}re not a bot/i.test(stderr);

export function botCheckMessage(cookiesFrom: string | undefined): string {
  return cookiesFrom
    ? `YouTube wants a sign-in check, and the cookies from ${cookiesFrom} didn't pass it. Open youtube.com in ${cookiesFrom}, make sure you're signed in, then restart npm run dev.`
    : 'YouTube wants a sign-in check. Stop npm run dev and start it again as DOJO_YOUTUBE_COOKIES=chrome npm run dev (or firefox, safari: the browser where you are signed in to YouTube).';
}

/** yt-dlp's last ERROR line, cleaned for the deck's status text. */
export function errorFromStderr(stderr: string): string {
  const lines = stderr.split('\n').filter((l) => l.startsWith('ERROR:'));
  const last = lines.pop();
  if (!last) return 'yt-dlp failed. Try updating it (yt-dlp -U).';
  return last
    .replace(/^ERROR:\s*/, '')
    .replace(/^\[[^\]]+\]\s*[A-Za-z0-9_-]+:\s*/, '')
    .trim();
}

const TYPES: Record<string, string> = {
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.webm': 'audio/webm',
  '.opus': 'audio/ogg',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
};
export const contentTypeFor = (file: string): string => TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';

interface Run {
  code: number | null;
  stdout: string;
  stderr: string;
}

function run(bin: string, args: string[]): Promise<Run> {
  return new Promise((done, fail) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('error', (err: NodeJS.ErrnoException) =>
      fail(err.code === 'ENOENT' ? new HelperError(503, NOT_INSTALLED) : err),
    );
    child.on('close', (code) => done({ code, stdout, stderr }));
  });
}

/** Runs yt-dlp and hands over each line of its output as it comes. */
function runLines(bin: string, args: string[], onLine: (line: string) => void, signal?: AbortSignal): Promise<Run> {
  return new Promise((done, fail) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], signal });
    let stderr = '';
    let rest = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => {
      const lines = (rest + d).split('\n');
      rest = lines.pop() ?? '';
      for (const line of lines) if (line.trim()) onLine(line);
    });
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('error', (err: NodeJS.ErrnoException) =>
      fail(err.code === 'ENOENT' ? new HelperError(503, NOT_INSTALLED) : err),
    );
    child.on('close', (code) => {
      if (rest.trim()) onLine(rest);
      done({ code, stdout: '', stderr });
    });
  });
}

/** A playlist being listed, entry by entry, shared by everyone who asks for it while it runs. */
export interface ListJob {
  title: string | null;
  entries: HelperEntry[];
  done: boolean;
  error: HelperError | null;
  /** Called after each change; returns the unsubscribe. */
  watch(listener: () => void): () => void;
}

/** A finished playlist listing is reused this long (the crate lists it again right after the paste). */
export const LIST_KEEP_MS = 10 * 60 * 1000;

export interface HelperOptions {
  /** yt-dlp binary, or a function that finds (or fetches) it; default `yt-dlp` on PATH. */
  bin?: string | (() => Promise<string>);
  /** Where fetched audio is kept, so a track loads instantly the second time. */
  cacheDir?: string;
  /** A browser to borrow YouTube cookies from (`--cookies-from-browser`); default none. */
  cookiesFrom?: string;
  /** Clock, for the pause after a bot check. */
  now?: () => number;
  /** For a Mix's watch page and its seed's title (YouTube's oEmbed); default the global fetch. */
  fetch?: typeof fetch;
  /** Where the helper says how long a playlist took (the dev server's terminal). */
  log?: (message: string) => void;
}

export function createYouTubeHelper({
  bin: binOption = 'yt-dlp',
  cacheDir = resolve('.cache/youtube'),
  cookiesFrom,
  now = Date.now,
  fetch: doFetch = globalThis.fetch,
  log = () => undefined,
}: HelperOptions = {}) {
  /** Which yt-dlp to run; a failed lookup is tried again on the next request. */
  let found: Promise<string> | null = null;
  const binary = (): Promise<string> => {
    if (typeof binOption === 'string') return Promise.resolve(binOption);
    if (!found) {
      found = binOption().catch((err: unknown) => {
        found = null;
        if (err instanceof HelperError) throw err;
        throw new HelperError(503, couldNotFetch(err instanceof Error ? err.message : String(err)));
      });
    }
    return found;
  };
  const cookieArgs = cookiesFrom ? ['--cookies-from-browser', cookiesFrom] : [];
  const yt = async (args: string[]): Promise<Run> => run(await binary(), [...cookieArgs, ...args]);
  /** Until when downloads fail fast after YouTube's bot check (cached files are still served). */
  let blockedUntil = 0;
  const failed = (stderr: string): HelperError => {
    if (!isBotCheck(stderr)) return new HelperError(502, errorFromStderr(stderr));
    blockedUntil = now() + BOT_CHECK_PAUSE_MS;
    return new HelperError(429, botCheckMessage(cookiesFrom));
  };

  /** One download per video, shared by a deck load and the crate's background BPM read. */
  const inFlight = new Map<string, Promise<string>>();

  const cached = (id: string): string | null => {
    try {
      const hit = readdirSync(cacheDir).find((f) => f.startsWith(`${id}.`));
      return hit ? join(cacheDir, hit) : null;
    } catch {
      return null;
    }
  };

  async function version(): Promise<string> {
    const r = await yt(['--version']);
    if (r.code !== 0) throw new HelperError(503, NOT_INSTALLED);
    return r.stdout.trim();
  }

  async function list(kind: string, id: string): Promise<HelperListing> {
    let args: string[];
    if (kind === 'playlist' && PLAYLIST_ID.test(id)) {
      const end = isMix(id) ? MIX_ENTRIES : MAX_PLAYLIST_ENTRIES;
      args = ['-J', '--flat-playlist', '--playlist-end', String(end), '--no-warnings', playlistUrl(id)];
    } else if (kind === 'video' && VIDEO_ID.test(id)) {
      args = ['-J', '--no-playlist', '--no-warnings', `https://www.youtube.com/watch?v=${id}`];
    } else throw new HelperError(400, "That isn't a YouTube video or playlist link.");
    const r = await yt(args);
    if (r.code !== 0) throw failed(r.stderr);
    try {
      return listingFromInfo(JSON.parse(r.stdout));
    } catch (err) {
      if (err instanceof HelperError) throw err;
      throw new HelperError(502, "Couldn't read yt-dlp's answer. Try updating it (yt-dlp -U).");
    }
  }

  const listJobs = new Map<string, { job: ListJob; at: number }>();

  /**
   * Lists a playlist one entry at a time (`yt-dlp -j --flat-playlist` prints each as it reads
   * it), so the crate can show the first tracks while YouTube is still paging through the rest.
   */
  function listStream(id: string): ListJob {
    if (!PLAYLIST_ID.test(id)) throw new HelperError(400, "That isn't a YouTube video or playlist link.");
    const kept = listJobs.get(id);
    if (kept && !kept.job.error && (!kept.job.done || now() - kept.at < LIST_KEEP_MS)) return kept.job;
    const listeners = new Set<() => void>();
    const job: ListJob = {
      title: null,
      entries: [],
      done: false,
      error: null,
      watch(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const changed = () => {
      for (const l of [...listeners]) l();
    };
    listJobs.set(id, { job, at: now() });
    const seen = new Set<string>();
    let fromYtDlp = 0;
    let fromPage = 0;
    const started = now();
    const ytDlp = new AbortController();
    const finish = (why: string) => {
      if (job.done) return;
      log(`  YouTube ${id}: ${job.entries.length} tracks, ${why} after ${((now() - started) / 1000).toFixed(1)} s`);
      job.done = true;
      listJobs.set(id, { job, at: now() });
      if (job.error) listJobs.delete(id);
      changed();
    };
    const add = (entry: HelperEntry, from: string) => {
      if (seen.has(entry.id)) return;
      if (!job.entries.length) log(`  YouTube ${id}: first track after ${((now() - started) / 1000).toFixed(1)} s (${from})`);
      seen.add(entry.id);
      job.entries.push(entry);
    };
    // A Mix comes from one watch page, so yt-dlp prints all of it at once, after its own start-up
    // (seconds on some Macs). Two quicker ways in, raced against it: the watch page read here
    // directly (the whole Mix in one request), and YouTube's oEmbed for the seed video's name.
    const seed = mixSeed(id);
    const mixFull = () => job.entries.length >= MIX_ENTRIES;
    if (seed) {
      void seedEntry(seed).then((entry) => {
        if (!entry || job.done || job.entries.length) return;
        job.title ??= `Mix - ${entry.title}`;
        add(entry, 'oEmbed');
        changed();
      });
      void readFast<HelperListing>(id, true).then((mix) => {
        if (!mix || job.done) return;
        job.title ??= mix.title;
        fromPage = mix.entries.length;
        for (const entry of mix.entries) if (!mixFull()) add(entry, 'watch page');
        changed();
        // The page holds the whole Mix (yt-dlp reads the same page), so the listing is done:
        // the crate is ready and its BPM reads start now, not when yt-dlp gets there.
        finish('watch page done');
        ytDlp.abort();
      });
    } else {
      // A plain playlist: its page has the first 100 tracks. With no more pages that's the whole
      // listing; with more, yt-dlp goes on and brings the rest (the first 100 again are skipped).
      void readFast<PagePlaylist>(id, false).then((page) => {
        if (!page || job.done) return;
        job.title ??= page.title;
        fromPage = page.entries.length;
        for (const entry of page.entries) add(entry, 'playlist page');
        changed();
        if (page.more) return;
        finish('playlist page done');
        ytDlp.abort();
      });
    }
    const end = isMix(id) ? MIX_ENTRIES : MAX_PLAYLIST_ENTRIES;
    // --lazy-playlist: without it yt-dlp reads every page of the playlist before printing the first entry.
    const args = ['-j', '--flat-playlist', '--lazy-playlist', '--playlist-end', String(end), '--no-warnings', playlistUrl(id)];
    binary()
      .then((bin) =>
        runLines(bin, [...cookieArgs, ...args], (line) => {
          if (job.done) return;
          let info: RawEntry & { playlist_title?: unknown };
          try {
            info = JSON.parse(line) as typeof info;
          } catch {
            return;
          }
          job.title ??= text(info.playlist_title) ?? 'YouTube';
          const entry = entryFromInfo(info);
          if (entry) {
            fromYtDlp++;
            if (!seed || !mixFull()) add(entry, 'yt-dlp');
          }
          changed();
        }, ytDlp.signal),
      )
      .then((r) => {
        if (job.done) return;
        // The seed alone isn't a listing; the watch page's Mix is.
        if (r.code !== 0 && !fromYtDlp && !fromPage) job.error = failed(r.stderr);
      })
      .catch((err: unknown) => {
        if (job.done) return;
        job.error = err instanceof HelperError ? err : new HelperError(500, 'The YouTube helper failed.');
      })
      .finally(() => finish('yt-dlp done'));
    return job;
  }

  /**
   * A Mix or plain playlist read without yt-dlp, or null (yt-dlp still lists it). YouTube doesn't
   * always serve the page the same way, so a miss goes on to YouTube's own JSON API (what the
   * page itself calls, and yt-dlp too), then the page once more; each miss says why in the log.
   */
  async function readFast<T>(id: string, mix: boolean): Promise<T | null> {
    const name = mix ? 'watch page' : 'playlist page';
    const fromData = (mix ? mixFromData : playlistFromData) as (data: unknown) => T | null;
    let clientVersion = INNERTUBE_VERSION;
    const missed = (why: string) => log(`  YouTube ${id}: ${name} missed (${why})`);
    const page = async (): Promise<T | null> => {
      try {
        const res = await doFetch(playlistUrl(id), {
          headers: { 'Accept-Language': 'en-US,en;q=0.9', 'User-Agent': BROWSER_UA },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return missed(`HTTP ${res.status}`), null;
        const html = await res.text();
        clientVersion = /"INNERTUBE_CLIENT_VERSION":"([\d.]+)"/.exec(html)?.[1] ?? clientVersion;
        const data = scriptJson(html, 'ytInitialData');
        if (!data) return missed(`no ytInitialData${res.url && !res.url.startsWith('https://www.youtube.com/') ? ` at ${res.url.slice(0, 60)}` : ''}`), null;
        return fromData(data) ?? (missed('no tracks in ytInitialData'), null);
      } catch (err) {
        return missed(err instanceof Error ? err.message : 'fetch failed'), null;
      }
    };
    const api = async (): Promise<T | null> => {
      const seed = mixSeed(id);
      const body = mix ? { videoId: seed, playlistId: id } : { browseId: `VL${id}` };
      try {
        const res = await doFetch(`https://www.youtube.com/youtubei/v1/${mix ? 'next' : 'browse'}?prettyPrint=false`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': BROWSER_UA,
            'X-YouTube-Client-Name': '1',
            'X-YouTube-Client-Version': clientVersion,
          },
          body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion, hl: 'en', gl: 'US' } }, ...body }),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return missed(`API HTTP ${res.status}`), null;
        return fromData(await res.json()) ?? (missed('no tracks from the API'), null);
      } catch (err) {
        return missed(`API ${err instanceof Error ? err.message : 'failed'}`), null;
      }
    };
    return (await page()) ?? (await api()) ?? (await new Promise((r) => setTimeout(r, PAGE_RETRY_MS)), await page());
  }

  /** A video's title and channel from YouTube's oEmbed (no yt-dlp start-up), or null. */
  async function seedEntry(videoId: string): Promise<HelperEntry | null> {
    try {
      const watch = `https://www.youtube.com/watch?v=${videoId}`;
      const res = await doFetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { title?: unknown; author_name?: unknown };
      return entryFromInfo({ id: videoId, title: body.title, channel: body.author_name });
    } catch {
      return null;
    }
  }

  async function download(id: string): Promise<string> {
    if (now() < blockedUntil) throw new HelperError(429, botCheckMessage(cookiesFrom));
    mkdirSync(cacheDir, { recursive: true });
    const tmp = mkdtempSync(join(cacheDir, `.tmp-${id}-`));
    try {
      const r = await yt([
        '-f',
        'bestaudio[ext=m4a]/bestaudio',
        '--no-playlist',
        '--no-warnings',
        '--no-progress',
        '--match-filter',
        `!is_live & duration <= ${MAX_SECONDS}`,
        '-o',
        join(tmp, `${id}.%(ext)s`),
        `https://www.youtube.com/watch?v=${id}`,
      ]);
      if (r.code !== 0) throw failed(r.stderr);
      blockedUntil = 0;
      const file = readdirSync(tmp).find((f) => f.startsWith(`${id}.`) && !f.endsWith('.part'));
      if (!file) throw new HelperError(422, 'That video is live or longer than 15 minutes, so DoJo skipped it.');
      const target = join(cacheDir, file);
      renameSync(join(tmp, file), target);
      return target;
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  // yt-dlp runs: a deck's load starts at once; background reads (the crates' BPM) take at most
  // BACKGROUND_DOWNLOADS runs between them, so they never hold up a deck (yt-dlp's start-up alone
  // is 15-20 s on some Macs).
  let running = 0;
  const backlog: { id: string; go: () => void }[] = [];
  const startNext = () => {
    while (running < BACKGROUND_DOWNLOADS && backlog.length) {
      running++;
      backlog.shift()!.go();
    }
  };
  /** Resolves when this run may start. */
  const slot = (id: string, background: boolean) =>
    new Promise<void>((go) => {
      if (!background) {
        running++;
        go();
        return;
      }
      backlog.push({ id, go });
      startNext();
    });
  const done = () => {
    running--;
    startNext();
  };

  /**
   * The cached file for a video, fetching it first if needed. A `background` fetch waits its turn;
   * a deck's asks for one still waiting moves it to the front and starts it now.
   */
  function audio(id: string, { background = false }: { background?: boolean } = {}): Promise<string> {
    if (!VIDEO_ID.test(id)) return Promise.reject(new HelperError(400, "That isn't a YouTube video id."));
    const hit = cached(id);
    if (hit) return Promise.resolve(hit);
    let job = inFlight.get(id);
    if (job) {
      const queued = background ? -1 : backlog.findIndex((b) => b.id === id);
      if (queued >= 0) {
        const [b] = backlog.splice(queued, 1);
        running++;
        b.go();
      }
      return job;
    }
    job = slot(id, background)
      .then(() => download(id).finally(done))
      .finally(() => inFlight.delete(id));
    inFlight.set(id, job);
    return job;
  }

  /** Connect-style middleware for `/__yt/*`. */
  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const sendJson = (status: number, body: unknown) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(body));
    };
    if (!isAllowedRequest(req.method, req.headers)) return sendJson(403, { error: 'Forbidden' });
    const url = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (url.pathname === '/health') return sendJson(200, { version: await version() });
      if (url.pathname === '/list') {
        return sendJson(200, await list(url.searchParams.get('kind') ?? '', url.searchParams.get('id') ?? ''));
      }
      if (url.pathname === '/list-stream') {
        // One JSON line per change: {"title"}, {"entries": [...new ones]}, then {"done": true} or {"error"}.
        const job = listStream(url.searchParams.get('id') ?? '');
        let sent = 0;
        let titled = false;
        let started = false;
        const flush = () => {
          if (!started) {
            // Wait for something to say, so an early failure is still an HTTP error.
            if (job.error && !job.entries.length) {
              stop();
              return sendJson(job.error.status, { error: job.error.message });
            }
            if (!job.entries.length && !job.done) return;
            started = true;
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/x-ndjson');
            res.setHeader('Cache-Control', 'no-store');
          }
          let out = '';
          if (!titled && job.title !== null) {
            titled = true;
            out += JSON.stringify({ title: job.title }) + '\n';
          }
          if (job.entries.length > sent) {
            out += JSON.stringify({ entries: job.entries.slice(sent) }) + '\n';
            sent = job.entries.length;
          }
          if (job.done) out += JSON.stringify(job.error ? { error: job.error.message } : { done: true }) + '\n';
          if (out) res.write(out);
          if (job.done) {
            stop();
            res.end();
          }
        };
        const unwatch = job.watch(flush);
        // The listing goes on when the browser stops reading: the next ask picks it up.
        const stop = () => {
          unwatch();
          req.off('close', stop);
        };
        req.on('close', stop);
        flush();
        return;
      }
      if (url.pathname === '/audio') {
        const file = await audio(url.searchParams.get('id') ?? '', { background: url.searchParams.get('bg') === '1' });
        if (req.destroyed) return; // the deck moved on; the file stays cached
        res.statusCode = 200;
        res.setHeader('Content-Type', contentTypeFor(file));
        res.setHeader('Content-Length', String(statSync(file).size));
        res.setHeader('Cache-Control', 'no-store');
        createReadStream(file).pipe(res);
        return;
      }
      sendJson(404, { error: 'Not found' });
    } catch (err) {
      const status = err instanceof HelperError ? err.status : 500;
      const message = err instanceof Error ? err.message : 'The YouTube helper failed.';
      sendJson(status, { error: message });
    }
  }

  return { handle, list, listStream, audio, version, binary };
}

/** The Vite plugin: registers `/__yt` and the flag on the dev server only; DOJO_YOUTUBE=0 turns it off. */
export function youtubeHelper(options: HelperOptions = {}): Plugin {
  const enabled = process.env[YOUTUBE_FLAG_ENV] !== '0';
  return {
    name: 'dojo-youtube-helper',
    apply: 'serve',
    config: () =>
      enabled ? { define: { 'import.meta.env.VITE_FEATURE_YOUTUBE': JSON.stringify('1') } } : undefined,
    configureServer(server) {
      if (!enabled) return;
      const log = (message: string) => server.config.logger.info(message);
      const cookiesFrom = process.env[YOUTUBE_COOKIES_ENV]?.trim() || undefined;
      const helper = createYouTubeHelper({ bin: () => ensureYtDlp({ log }), cookiesFrom, log, ...options });
      // Find or fetch yt-dlp now, so the first paste doesn't wait for a download.
      helper.binary().catch((err: Error) => server.config.logger.warn(`  ${err.message}`));
      server.middlewares.use('/__yt', (req, res) => void helper.handle(req, res));
      server.config.logger.info('  YouTube helper on: paste links from the crate (private use, dev only)');
      if (cookiesFrom) server.config.logger.info(`  YouTube helper uses your ${cookiesFrom} cookies for YouTube`);
    },
  };
}
