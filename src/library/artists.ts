import { FOLDER_ARTIST, UNKNOWN_ARTIST, VARIOUS_ARTISTS, type Album, type AlbumTrack } from './albums';

export type ArtistBucket = 'various' | 'unknown' | 'folder';

export interface ArtistGroup<T extends { album: Album }> {
  /** Normalised artist name (trimmed, lower case). */
  id: string;
  /** Display name: the first spelling seen. */
  artist: string;
  /** Set for the catch-all groups, which sort after real artists; null for a real artist. */
  bucket: ArtistBucket | null;
  /** The artist's albums, in input order. */
  items: T[];
  albumCount: number;
  /** Every track of every album, e.g. for albumChip over the BPM range. */
  tracks: AlbumTrack[];
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
const norm = (s: string) => s.trim().toLowerCase();

const BUCKETS: [ArtistBucket, string][] = [
  ['various', VARIOUS_ARTISTS],
  ['unknown', UNKNOWN_ARTIST],
  ['folder', FOLDER_ARTIST],
];
const bucketOf = (id: string): ArtistBucket | null => BUCKETS.find(([, name]) => norm(name) === id)?.[0] ?? null;

/**
 * Rolls albums up by artist (case-insensitive). Real artists sort A–Z, then the
 * Various artists, Unknown artist and Folder buckets. Items keep their input order.
 */
export function groupArtists<T extends { album: Album }>(items: T[]): ArtistGroup<T>[] {
  const groups = new Map<string, ArtistGroup<T>>();
  for (const item of items) {
    const id = norm(item.album.artist);
    let g = groups.get(id);
    if (!g) {
      g = { id, artist: item.album.artist, bucket: bucketOf(id), items: [], albumCount: 0, tracks: [] };
      groups.set(id, g);
    }
    g.items.push(item);
    g.albumCount++;
    g.tracks.push(...item.album.tracks);
  }
  const rank = (g: ArtistGroup<T>) => (g.bucket ? BUCKETS.findIndex(([b]) => b === g.bucket) : -1);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || collator.compare(a.artist, b.artist));
}
