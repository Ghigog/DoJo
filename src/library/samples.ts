import type { CrateFile, CrateProvider } from './library';
import { SAMPLE_TRACKS } from './samples-list';
import { trackIdentity } from './track-cache';

/** One of DoJo's own sample tracks (original, made by `scripts/samples/make_samples.py`), served from `public/samples/`. */
export interface SampleTrack {
  file: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  track: number;
  bpm: number;
  /** Camelot code as the app's key reader hears it (null: no clear key), so the crate and the deck agree. */
  musicKey: string | null;
  duration: number;
  size: number;
}

export const SAMPLES_ID = 'samples';
export const SAMPLES_NAME = 'Samples';

type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>;

/** The whole body as a Blob, reporting bytes as they arrive. */
async function download(
  fetchFn: Fetch,
  url: string,
  size: number,
  options: Parameters<CrateFile['open']>[0] = {},
): Promise<Blob> {
  const res = await fetchFn(url, { signal: options.signal });
  if (!res.ok) throw new Error(`Couldn't fetch ${url} (${res.status})`);
  const total = Number(res.headers.get('content-length')) || size;
  if (!res.body || !options.onProgress) return res.blob();
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.byteLength;
    options.onProgress(loaded, total);
  }
  return new Blob(parts as BlobPart[], { type: res.headers.get('content-type') ?? 'audio/mpeg' });
}

/**
 * The built-in Samples crate: DoJo's own tracks, so a new DJ can play before bringing music.
 * Tags, BPM and key are known up front, so the crate fills at once and nothing downloads
 * until a track is loaded into a deck.
 */
export function createSamplesProvider(
  tracks: SampleTrack[] = SAMPLE_TRACKS,
  base = `${import.meta.env.BASE_URL}samples/`,
  fetchFn: Fetch = (url, init) => fetch(url, init),
): CrateProvider {
  return {
    id: SAMPLES_ID,
    name: SAMPLES_NAME,
    async scan() {
      return tracks.map(
        (t): CrateFile => ({
          key: t.file,
          name: t.file,
          folder: '',
          size: t.size,
          identity: trackIdentity(SAMPLES_ID, t.file, t.size),
          hint: { title: t.title, artist: t.artist, album: t.album, genre: t.genre, track: t.track },
          known: { tags: null, bpm: t.bpm, musicKey: t.musicKey, duration: t.duration },
          open: (options) => download(fetchFn, base + t.file, t.size, options),
        }),
      );
    },
  };
}
