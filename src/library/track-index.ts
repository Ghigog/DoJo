import { FOLDER_ARTIST, UNKNOWN_ARTIST, VARIOUS_ARTISTS, shownTags, type Album, type AlbumTrack } from './albums';
import { harmonicMatch } from '../audio/key/key';
import { inReach, tempoChangeTo, type KnownBpm } from './bpm-chip';
import { genreKey, NO_GENRE, NO_GENRE_KEY, splitGenres } from './genre';
import type { CrateState } from './library';

/**
 * One index over every crate, whatever its source (local folder, Koofr, …):
 * a flat list of tracks with their genres, for browsing by genre instead of
 * by the folder layout. Pure and UI-free.
 */

/** What the index needs from a crate. */
export interface IndexSource {
  id: string;
  name: string;
  state(): Pick<CrateState, 'albums'>;
}

export interface IndexedTrack {
  /** Unique across crates. */
  id: string;
  sourceId: string;
  sourceName: string;
  /** The track's key inside its crate. */
  key: string;
  title: string;
  artist: string;
  album: string;
  /** Display names, tags' spelling (or the DJ's own). */
  genres: string[];
  /** `genreKey` of each genre; [NO_GENRE_KEY] when there is none. */
  genreKeys: string[];
  /** Where the genre came from. */
  /** Where the genre came from: the DJ, the file's tags, an online lookup by artist, or nowhere. */
  genreFrom: 'mine' | 'tags' | 'online' | 'none';
  bpm: KnownBpm;
  duration?: number;
  /** Camelot key ("8A"), null when none was found, undefined until analysed. */
  musicKey?: string | null;
  /** False while the file's tags are still to be read (its genre may yet turn up). */
  tagsRead: boolean;
  /** For loading through the crate's usual pick. */
  albumRef: Album;
  trackRef: AlbumTrack;
}

export interface GenreCount {
  key: string;
  name: string;
  count: number;
}

export type TrackSort = 'bpm' | 'nearest' | 'artist';

export interface TrackQuery {
  /** A genre key; null for every genre. */
  genre: string | null;
  /** Free text over title, artist, album and genre. */
  text: string;
  sort: TrackSort;
  /** The other deck's BPM, for 'nearest' and for the "in reach" filter. */
  peerBpm?: number | null;
  /** Only tracks the ±20% tempo slider can bring to `peerBpm`. */
  inReachOnly?: boolean;
  /** The other deck's key (Camelot), for `keyFitsOnly`. */
  peerKey?: string | null;
  /** Only tracks whose key mixes with `peerKey` (same, ±1 or relative). */
  keyFitsOnly?: boolean;
}

/** Album artists that are labels, not people. */
const PLACEHOLDER_ARTISTS = new Set([FOLDER_ARTIST, UNKNOWN_ARTIST, VARIOUS_ARTISTS]);

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** Folds case and accents for search. */
export function fold(s: string): string {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Every track of every crate, with its genres resolved (the DJ's own wins over the tags'). */
export interface IndexOptions {
  /** Genres found online for an artist, used when a track has neither the DJ's genre nor a tagged one. */
  artistGenres?: (artist: string) => string[] | undefined;
}

export function buildTrackIndex(sources: IndexSource[], options: IndexOptions = {}): IndexedTrack[] {
  const out: IndexedTrack[] = [];
  for (const source of sources) {
    for (const album of source.state().albums) {
      for (const track of album.tracks) {
        const mine = track.source.genre;
        const artist = track.artist || (PLACEHOLDER_ARTISTS.has(album.artist) ? '' : album.artist);
        const tagged = splitGenres(mine ?? shownTags(track.source)?.genre ?? undefined);
        const online = !tagged.length && artist ? (options.artistGenres?.(artist) ?? []) : [];
        const genres = tagged.length ? tagged : online;
        out.push({
          id: `${source.id}\u0000${track.key}`,
          sourceId: source.id,
          sourceName: source.name,
          key: track.key,
          title: track.title,
          artist,
          album: album.title,
          genres,
          genreKeys: genres.length ? genres.map(genreKey) : [NO_GENRE_KEY],
          genreFrom: mine ? 'mine' : tagged.length ? 'tags' : online.length ? 'online' : 'none',
          bpm: track.bpm,
          ...(track.musicKey !== undefined ? { musicKey: track.musicKey } : {}),
          tagsRead: track.source.tags !== undefined,
          ...(track.duration !== undefined ? { duration: track.duration } : {}),
          albumRef: album,
          trackRef: track,
        });
      }
    }
  }
  return out;
}

/**
 * The genres in the index with their track counts, biggest first. Each shows
 * its most common spelling. Tracks without a genre come last, as "No genre".
 */
export function listGenres(tracks: IndexedTrack[]): GenreCount[] {
  const byKey = new Map<string, { count: number; names: Map<string, number> }>();
  let none = 0;
  for (const t of tracks) {
    if (!t.genres.length) {
      none++;
      continue;
    }
    t.genres.forEach((name, i) => {
      const key = t.genreKeys[i];
      let g = byKey.get(key);
      if (!g) byKey.set(key, (g = { count: 0, names: new Map() }));
      g.count++;
      g.names.set(name, (g.names.get(name) ?? 0) + 1);
    });
  }
  const out: GenreCount[] = [...byKey].map(([key, g]) => ({
    key,
    // Most used spelling; on a tie, one with capitals ("Deep House" over "deep house").
    name: [...g.names].sort((a, b) => b[1] - a[1] || capitals(b[0]) - capitals(a[0]))[0][0],
    count: g.count,
  }));
  out.sort((a, b) => b.count - a.count || collator.compare(a.name, b.name));
  if (none) out.push({ key: NO_GENRE_KEY, name: NO_GENRE, count: none });
  return out;
}

const capitals = (s: string) => s.replace(/[^A-Z]/g, '').length;

const usable = (n: KnownBpm): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/** Filters by genre, text and tempo reach, then sorts. Unknown BPMs sort last. */
export function queryTracks(tracks: IndexedTrack[], query: TrackQuery): IndexedTrack[] {
  const words = fold(query.text).split(/\s+/).filter(Boolean);
  const peer = usable(query.peerBpm) ? query.peerBpm : null;
  const hit = tracks.filter((t) => {
    if (query.genre !== null && !t.genreKeys.includes(query.genre)) return false;
    if (query.inReachOnly && peer !== null && !(usable(t.bpm) && inReach(t.bpm, peer))) return false;
    if (query.keyFitsOnly && query.peerKey && !harmonicMatch(t.musicKey, query.peerKey)) return false;
    if (!words.length) return true;
    const hay = fold(`${t.title} ${t.artist} ${t.album} ${t.genres.join(' ')} ${t.musicKey ?? ''}`);
    return words.every((w) => hay.includes(w));
  });
  const byName = (a: IndexedTrack, b: IndexedTrack) =>
    collator.compare(a.artist, b.artist) || collator.compare(a.title, b.title);
  const byBpm = (a: IndexedTrack, b: IndexedTrack) => {
    const ua = usable(a.bpm);
    const ub = usable(b.bpm);
    if (ua && ub) return (a.bpm as number) - (b.bpm as number) || byName(a, b);
    return ua ? -1 : ub ? 1 : byName(a, b);
  };
  let compare = byBpm;
  if (query.sort === 'artist') compare = byName;
  else if (query.sort === 'nearest' && peer !== null) {
    compare = (a, b) => {
      const ua = usable(a.bpm);
      const ub = usable(b.bpm);
      if (ua && ub) {
        const da = Math.abs(tempoChangeTo(a.bpm as number, peer));
        const db = Math.abs(tempoChangeTo(b.bpm as number, peer));
        return da - db || byName(a, b);
      }
      return ua ? -1 : ub ? 1 : byName(a, b);
    };
  }
  return hit.sort(compare);
}

/** Tracks by the same artist as `track` (any crate), for setting a genre on all of them at once. */
export function sameArtist(tracks: IndexedTrack[], track: IndexedTrack): IndexedTrack[] {
  const name = fold(track.artist.trim());
  if (!name) return [track];
  return tracks.filter((t) => fold(t.artist.trim()) === name);
}

/** Artists with tracks that have no genre at all, A–Z: what an online lookup could fill in. */
export function artistsWithoutGenre(tracks: IndexedTrack[]): string[] {
  const out = new Map<string, string>();
  for (const t of tracks) if (t.genreFrom === 'none' && t.artist) out.set(fold(t.artist.trim()), t.artist.trim());
  return [...out.values()].sort((a, b) => collator.compare(a, b));
}

/** Every track of `track`'s crate (a playlist or a genre folder), for one genre on all of it. */
export function sameCrate(tracks: IndexedTrack[], track: IndexedTrack): IndexedTrack[] {
  return tracks.filter((t) => t.sourceId === track.sourceId);
}
