import { describe, expect, it, vi } from 'vitest';
import { ARTIST_GENRES_KEY, RETRY_MISS_MS, createArtistGenres } from './artist-genres';

function memoryStorage() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
}

const noSleep = async () => {};

describe('artist genres', () => {
  it('looks each artist up once, remembers hits and misses, and reports progress', async () => {
    const storage = memoryStorage();
    const lookup = vi.fn(async (a: string) => (a === 'Lola Ferro' ? ['Deep House'] : null));
    const genres = createArtistGenres({ lookup, storage, sleep: noSleep });
    const seen: number[] = [];
    const result = await genres.run(['Lola Ferro', 'lola ferro ', 'Nobody', ''], { onProgress: (p) => seen.push(p.done) });
    expect(result).toEqual({ done: 2, total: 2, found: 1 });
    expect(seen).toEqual([1, 2]);
    expect(genres.genresFor('LOLA FERRO')).toEqual(['Deep House']);
    expect(genres.genresFor('Nobody')).toBeUndefined();
    expect(genres.known('Nobody')).toBe(true);

    // A new session reads them back and asks nothing again.
    const again = createArtistGenres({ lookup, storage, sleep: noSleep });
    expect(again.genresFor('Lola Ferro')).toEqual(['Deep House']);
    expect((await again.run(['Lola Ferro', 'Nobody'])).total).toBe(0);
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(JSON.parse(storage.getItem(ARTIST_GENRES_KEY)!)).toHaveProperty('nobody');
  });

  it('tries a miss again after a while', async () => {
    let now = 1000;
    const genres = createArtistGenres({ lookup: async () => null, storage: memoryStorage(), now: () => now, sleep: noSleep });
    await genres.run(['Nobody']);
    expect(genres.known('Nobody')).toBe(true);
    now += RETRY_MISS_MS + 1;
    expect(genres.known('Nobody')).toBe(false);
  });

  it('stops on a network error or abort and keeps what it found', async () => {
    const lookup = vi.fn(async (a: string) => {
      if (a === 'B') throw new Error('offline');
      return ['Disco'];
    });
    const genres = createArtistGenres({ lookup, storage: memoryStorage(), sleep: noSleep });
    expect(await genres.run(['A', 'B', 'C'])).toEqual({ done: 1, total: 3, found: 1 });
    expect(genres.known('C')).toBe(false);

    const abort = new AbortController();
    const slow = createArtistGenres({
      lookup: async () => {
        abort.abort();
        return ['Disco'];
      },
      storage: memoryStorage(),
      sleep: noSleep,
    });
    expect((await slow.run(['X', 'Y'], { signal: abort.signal })).done).toBe(1);
  });

  it('ignores broken storage', () => {
    const storage = memoryStorage();
    storage.setItem(ARTIST_GENRES_KEY, '{"a":{"genres":"x"},"b":{"genres":["Disco"],"at":1}}');
    const genres = createArtistGenres({ lookup: async () => null, storage });
    expect(genres.genresFor('a')).toBeUndefined();
    expect(genres.genresFor('b')).toEqual(['Disco']);
  });
});
