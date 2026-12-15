import { SourceError, type DownloadOptions, type Listing, type MusicSource, type SourceDescriptor } from '../source';
import { formatDuration, HELPER_HEADER, linkPath, parseYouTubeLink, videoIdOf } from './links';
import { videoTrackInfo } from './titles';

export const YOUTUBE_DESCRIPTOR: SourceDescriptor = {
  id: 'youtube',
  displayName: 'YouTube',
  icon: 'youtube',
  auth: 'none',
};

export interface YouTubeSourceOptions {
  fetch: typeof fetch;
  /** The dev-server helper route. */
  baseUrl?: string;
}

interface HelperListing {
  title: string;
  entries: { id: string; title: string; duration: number | null; artist?: string; channel?: string }[];
}

const HELPER_DOWN = "Can't reach the YouTube helper. Restart npm run dev.";
const NOTHING_PLAYABLE = 'Nothing playable there (private, deleted or live).';

/** Helper entries as files. Playlist order is kept. The ".m4a" lets track titles keep their dots ("Mr. Brightside"). */
const filesOf = (root: string, entries: HelperListing['entries']): Listing['files'] =>
  entries.map((e) => ({
    name: `${e.title}.m4a`,
    path: `${root}/${e.id}`,
    size: 0,
    detail: formatDuration(e.duration),
    tags: videoTrackInfo(e.title, e),
  }));

/** Background (BPM) downloads at once, across every crate on this source. */
export const BACKGROUND_FETCHES = 2;

/**
 * A MusicSource over the dev-only yt-dlp helper. Paths are "/video/<id>" and
 * "/playlist/<id>" (as folders); their files are "<folder path>/<videoId>".
 */
export function createYouTubeSource({ fetch: doFetch, baseUrl = '/__yt' }: YouTubeSourceOptions): MusicSource {
  let backgroundRunning = 0;
  const backgroundWaiting: (() => void)[] = [];
  function backgroundTurn(signal?: AbortSignal): Promise<void> {
    if (backgroundRunning < BACKGROUND_FETCHES) {
      backgroundRunning++;
      return Promise.resolve();
    }
    return new Promise((go, fail) => {
      const turn = () => {
        signal?.removeEventListener('abort', quit);
        backgroundRunning++;
        go();
      };
      const quit = () => {
        const i = backgroundWaiting.indexOf(turn);
        if (i >= 0) backgroundWaiting.splice(i, 1);
        fail(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
      };
      signal?.addEventListener('abort', quit, { once: true });
      backgroundWaiting.push(turn);
    });
  }
  function backgroundDone() {
    backgroundRunning--;
    backgroundWaiting.shift()?.();
  }

  async function request(path: string, signal?: AbortSignal): Promise<Response> {
    let res: Response;
    try {
      res = await doFetch(`${baseUrl}${path}`, { headers: { [HELPER_HEADER]: '1' }, signal });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new SourceError('unreachable', HELPER_DOWN);
    }
    if (!res.ok) {
      let message = HELPER_DOWN;
      try {
        const body = (await res.json()) as { error?: unknown };
        if (typeof body.error === 'string' && body.error) message = body.error;
      } catch {
        /* not the helper's JSON: keep the generic message */
      }
      throw new SourceError('unreachable', message);
    }
    return res;
  }

  return {
    descriptor: YOUTUBE_DESCRIPTOR,

    async connect() {
      await request('/health');
    },

    async list(path) {
      const [kind, id] = path.split('/').filter(Boolean);
      if (!kind || !id) return { folders: [], files: [] };
      const res = await request(`/list?kind=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}`);
      let data: HelperListing;
      try {
        data = (await res.json()) as HelperListing;
      } catch {
        throw new SourceError('unreachable', HELPER_DOWN);
      }
      const listing: Listing = { title: data.title, folders: [], files: filesOf(`/${kind}/${id}`, data.entries) };
      if (!listing.files.length) throw new SourceError('unreachable', NOTHING_PLAYABLE);
      return listing;
    },

    async listEach(path, onFiles, signal) {
      const [kind, id] = path.split('/').filter(Boolean);
      if (kind !== 'playlist' || !id) {
        const listing = await this.list(path);
        if (listing.files.length) onFiles(listing.files, listing.title);
        return listing;
      }
      const res = await request(`/list-stream?id=${encodeURIComponent(id)}`, signal);
      const root = `/${kind}/${id}`;
      const listing: Listing = { folders: [], files: [] };
      const take = (line: string) => {
        let msg: { title?: unknown; entries?: unknown; error?: unknown };
        try {
          msg = JSON.parse(line) as typeof msg;
        } catch {
          return;
        }
        if (typeof msg.error === 'string') throw new SourceError('unreachable', msg.error || HELPER_DOWN);
        if (typeof msg.title === 'string') listing.title = msg.title;
        if (Array.isArray(msg.entries)) {
          const files = filesOf(root, msg.entries as HelperListing['entries']);
          listing.files.push(...files);
          if (files.length) onFiles(files, listing.title);
        }
      };
      const body = res.body;
      if (!body) {
        for (const line of (await res.text()).split('\n')) if (line.trim()) take(line);
      } else {
        const reader = body.pipeThrough(new TextDecoderStream()).getReader();
        let rest = '';
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            const lines = (rest + value).split('\n');
            rest = lines.pop() ?? '';
            for (const line of lines) if (line.trim()) take(line);
          }
        } catch (err) {
          if (err instanceof SourceError || signal?.aborted) throw err;
          throw new SourceError('unreachable', HELPER_DOWN);
        }
        if (rest.trim()) take(rest);
      }
      if (!listing.files.length) throw new SourceError('unreachable', NOTHING_PLAYABLE);
      return listing;
    },

    async download(path, { onProgress, signal, background }: DownloadOptions = {}) {
      const id = videoIdOf(path);
      if (!id) throw new SourceError('unreachable', "That isn't a YouTube video.");
      // Background reads take at most BACKGROUND_FETCHES of the browser's ~6 connections to the dev
      // server, across every crate, so a deck's load is never queued behind them.
      if (background) await backgroundTurn(signal);
      let res: Response;
      try {
        res = await request(`/audio?id=${encodeURIComponent(id)}${background ? '&bg=1' : ''}`, signal);
      } catch (err) {
        if (background) backgroundDone();
        throw err;
      }
      const parsed = Number(res.headers.get('Content-Length'));
      const total = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
      const type = res.headers.get('Content-Type') ?? '';
      if (background) return res.blob().finally(backgroundDone);
      if (!res.body) {
        const blob = await res.blob();
        onProgress?.(blob.size, total ?? blob.size);
        return blob;
      }
      const reader = res.body.getReader();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let loaded = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value as Uint8Array<ArrayBuffer>);
          loaded += value.byteLength;
          onProgress?.(loaded, total);
        }
      } catch (err) {
        if (signal?.aborted) throw err;
        throw new SourceError('unreachable', HELPER_DOWN);
      }
      return new Blob(chunks, { type });
    },
  };
}

/** A pasted link as a source path; `direct` for a single video (load it, don't browse). */
export function youtubeLinkPath(text: string): { path: string; direct: boolean } | null {
  const link = parseYouTubeLink(text);
  return link ? { path: linkPath(link), direct: link.kind === 'video' } : null;
}
