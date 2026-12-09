import { groupAlbums, type ScannedTrack } from '../../library/albums';
import { fakeTracks } from '../crate/fake-crate';
import type { GenreSource } from './genre-browser';

const GENRES = ['Deep House', 'Disco', 'Drum & Bass', 'Techno', 'deep house', 'DnB', 'Hip-Hop', 'Garage; Dubstep'];

/** The crate demo's tracks with genres: by artist, spelt a few ways, some left untagged. Demo and test only. */
export function fakeGenreTracks(): ScannedTrack[] {
  const artists = new Map<string, number>();
  const KEYS = ['8A', '9A', '8B', '3B', '11A', '7A', null];
  return fakeTracks().map((track, i) => {
    const t = { ...track, musicKey: KEYS[i % KEYS.length] };
    const artist = t.tags?.artist;
    if (!t.tags || !artist) return t;
    if (!artists.has(artist)) artists.set(artist, artists.size);
    const n = artists.get(artist)!;
    // Every fourth artist has no genre tag, like a library sorted only by folder.
    if (n % 4 === 3) return t;
    return { ...t, tags: { ...t.tags, genre: GENRES[n % GENRES.length] } };
  });
}

/** A crate over `tracks` that remembers the DJ's genres, like a library crate. */
export function createFakeGenreSource(
  tracks: ScannedTrack[] = fakeGenreTracks(),
  options: { id?: string; name?: string } = {},
): GenreSource & { setTracks(next: ScannedTrack[]): void } {
  const { id = 'fake', name = 'Demo crate' } = options;
  const listeners = new Set<() => void>();
  let current = tracks;
  const emit = () => listeners.forEach((l) => l());
  return {
    id,
    name,
    state: () => ({ status: 'ready', albums: groupAlbums(current, name), reading: 0 }),
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    async setGenre(keys, genre) {
      const set = new Set(keys);
      current = current.map((t) => {
        if (!set.has(t.key)) return t;
        const { genre: _old, ...rest } = t;
        void _old;
        return genre ? { ...rest, genre } : rest;
      });
      emit();
    },
    setTracks(next) {
      current = next;
      emit();
    },
  };
}
