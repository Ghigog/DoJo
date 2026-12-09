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

/**
 * A MusicSource over the dev-only yt-dlp helper. Paths are "/video/<id>" and
 * "/playlist/<id>" (as folders); their files are "<folder path>/<videoId>".
 */
export function createYouTubeSource({ fetch: doFetch, baseUrl = '/__yt' }: YouTubeSourceOptions): MusicSource {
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
      const root = `/${kind}/${id}`;
      const listing: Listing = {
        title: data.title,
        folders: [],
        // Playlist order is kept. The ".m4a" lets track titles keep their dots ("Mr. Brightside").
        files: data.entries.map((e) => ({
          name: `${e.title}.m4a`,
          path: `${root}/${e.id}`,
          size: 0,
          detail: formatDuration(e.duration),
          tags: videoTrackInfo(e.title, e),
        })),
      };
      if (!listing.files.length) throw new SourceError('unreachable', 'Nothing playable there (private, deleted or live).');
      return listing;
    },

    async download(path, { onProgress, signal }: DownloadOptions = {}) {
      const id = videoIdOf(path);
      if (!id) throw new SourceError('unreachable', "That isn't a YouTube video.");
      const res = await request(`/audio?id=${encodeURIComponent(id)}`, signal);
      const parsed = Number(res.headers.get('Content-Length'));
      const total = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
      const type = res.headers.get('Content-Type') ?? '';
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
