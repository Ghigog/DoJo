import type { ArtistGenreLookup } from './musicbrainz';

/**
 * Genres found online per artist, remembered in localStorage so each artist is
 * looked up once, and queued one at a time (MusicBrainz allows one request a second).
 */

export interface ArtistGenreEntry {
  /** Empty when the artist wasn't found or has no genres. */
  genres: string[];
  /** When it was looked up (ms since epoch). */
  at: number;
}

export interface LookupProgress {
  done: number;
  total: number;
  /** Artists that got at least one genre so far. */
  found: number;
}

export interface ArtistGenres {
  /** Genres found for this artist; undefined when not looked up (or worth trying again). */
  genresFor(artist: string): string[] | undefined;
  /** True when `artist` was looked up recently, found or not. */
  known(artist: string): boolean;
  /** Looks up the artists not known yet, one at a time. Resolves with the final progress. */
  run(artists: string[], options?: { signal?: AbortSignal; onProgress?: (p: LookupProgress) => void }): Promise<LookupProgress>;
  isRunning(): boolean;
}

export const ARTIST_GENRES_KEY = 'dojo.artist-genres';
/** A miss is tried again after this long (MusicBrainz grows). */
export const RETRY_MISS_MS = 30 * 24 * 60 * 60 * 1000;
/** Pause between artists: two requests each, at most one a second. */
export const LOOKUP_GAP_MS = 2200;

export const artistKey = (artist: string) => artist.normalize('NFKC').trim().toLowerCase();

export interface ArtistGenresOptions {
  lookup: ArtistGenreLookup;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const defaultSleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      resolve();
    });
  });

function load(storage: Pick<Storage, 'getItem'> | undefined): Map<string, ArtistGenreEntry> {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(ARTIST_GENRES_KEY) ?? '{}');
    if (!raw || typeof raw !== 'object') return new Map();
    const out = new Map<string, ArtistGenreEntry>();
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const e = v as Partial<ArtistGenreEntry> | null;
      if (e && Array.isArray(e.genres) && e.genres.every((g) => typeof g === 'string') && typeof e.at === 'number') {
        out.set(k, { genres: e.genres, at: e.at });
      }
    }
    return out;
  } catch {
    return new Map();
  }
}

export function createArtistGenres({ lookup, storage, now = Date.now, sleep = defaultSleep }: ArtistGenresOptions): ArtistGenres {
  const entries = load(storage);
  let running = false;

  const save = () => {
    try {
      storage?.setItem(ARTIST_GENRES_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      /* storage full or blocked: lookups last this session */
    }
  };

  function known(artist: string): boolean {
    const e = entries.get(artistKey(artist));
    if (!e) return false;
    return e.genres.length > 0 || now() - e.at < RETRY_MISS_MS;
  }

  return {
    genresFor(artist) {
      const e = entries.get(artistKey(artist));
      return e && e.genres.length ? e.genres : undefined;
    },
    known,
    isRunning: () => running,
    async run(artists, { signal, onProgress } = {}) {
      // One per artist, spelt as first seen.
      const unique = new Map<string, string>();
      for (const a of artists) if (a.trim() && !unique.has(artistKey(a))) unique.set(artistKey(a), a.trim());
      const todo = [...unique.values()].filter((a) => !known(a));
      const progress: LookupProgress = { done: 0, total: todo.length, found: 0 };
      if (running || !todo.length) return progress;
      running = true;
      try {
        for (const artist of todo) {
          if (signal?.aborted) break;
          let genres: string[] | null;
          try {
            genres = await lookup(artist, signal);
          } catch {
            // Offline, rate-limited or aborted: stop, and keep what was found. A later run tries the rest.
            break;
          }
          entries.set(artistKey(artist), { genres: genres ?? [], at: now() });
          save();
          progress.done++;
          if (genres?.length) progress.found++;
          onProgress?.({ ...progress });
          if (progress.done < todo.length) await sleep(LOOKUP_GAP_MS, signal);
        }
      } finally {
        running = false;
      }
      return progress;
    },
  };
}
