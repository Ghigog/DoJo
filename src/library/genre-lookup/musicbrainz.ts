/**
 * Genre by artist from MusicBrainz (https://musicbrainz.org/doc/MusicBrainz_API), for
 * tracks whose files carry no genre. Only artist names leave the browser: no files,
 * no titles. MusicBrainz asks for at most one request a second, so lookups queue.
 */

export interface MbArtistHit {
  id: string;
  name: string;
  /** 0–100 match score from the search. */
  score?: number;
  aliases?: { name: string }[];
}

export interface MbGenre {
  name: string;
  count?: number;
}

/** Finds an artist's genres; null when MusicBrainz doesn't know the artist. */
export type ArtistGenreLookup = (artist: string, signal?: AbortSignal) => Promise<string[] | null>;

export const MUSICBRAINZ_ORIGIN = 'https://musicbrainz.org';
/** At most this many genres per artist: the strongest ones. */
export const MAX_GENRES = 2;

const fold = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');

/**
 * The search hit that is this artist: same name (or alias) once case, accents,
 * "The" and punctuation are folded, with a strong score. Guessing wrong would file
 * tracks under the wrong genre, so a near miss counts as not found.
 */
export function pickArtist(hits: MbArtistHit[], artist: string): MbArtistHit | null {
  const want = fold(artist);
  if (!want) return null;
  return (
    hits.find(
      (h) => (h.score ?? 100) >= 80 && (fold(h.name) === want || (h.aliases ?? []).some((a) => fold(a.name) === want)),
    ) ?? null
  );
}

const SMALL = new Set(['and', 'n', 'of', 'the', 'a']);
const UPPER = new Set(['uk', 'us', 'idm', 'edm', 'ebm', 'r&b', 'dnb']);

/** MusicBrainz genres are lowercase: "deep house" → "Deep House", "drum and bass" → "Drum and Bass". */
export function titleCase(name: string): string {
  return name
    .split(/(\s+|-)/)
    .map((w, i) => {
      const lower = w.toLowerCase();
      if (UPPER.has(lower)) return w.toUpperCase();
      if (i > 0 && SMALL.has(lower)) return lower;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join('');
}

/** The strongest genres by vote count, title-cased. */
export function topGenres(genres: MbGenre[], max = MAX_GENRES): string[] {
  return [...genres]
    .filter((g) => g.name && (g.count ?? 1) > 0)
    .sort((a, b) => (b.count ?? 1) - (a.count ?? 1))
    .slice(0, max)
    .map((g) => titleCase(g.name));
}

export interface MusicBrainzOptions {
  fetch: typeof fetch;
  baseUrl?: string;
}

/** Two requests per artist: a search for the artist, then its genres. */
export function createMusicBrainzLookup({ fetch: doFetch, baseUrl = MUSICBRAINZ_ORIGIN }: MusicBrainzOptions): ArtistGenreLookup {
  async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
    const res = await doFetch(`${baseUrl}/ws/2/${path}`, { signal });
    if (!res.ok) throw new Error(`MusicBrainz ${res.status}`);
    return (await res.json()) as T;
  }
  return async (artist, signal) => {
    const query = encodeURIComponent(`artist:"${artist.replace(/["\\]/g, ' ')}"`);
    const found = await get<{ artists?: MbArtistHit[] }>(`artist/?query=${query}&limit=5&fmt=json`, signal);
    const hit = pickArtist(found.artists ?? [], artist);
    if (!hit) return null;
    const detail = await get<{ genres?: MbGenre[] }>(`artist/${encodeURIComponent(hit.id)}?inc=genres&fmt=json`, signal);
    return topGenres(detail.genres ?? []);
  };
}
