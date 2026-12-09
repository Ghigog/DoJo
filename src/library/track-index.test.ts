import { describe, expect, it } from 'vitest';
import { groupAlbums, type ScannedTrack } from './albums';
import { NO_GENRE, NO_GENRE_KEY, genreKey } from './genre';
import { artistsWithoutGenre, buildTrackIndex, listGenres, queryTracks, sameArtist, sameCrate, type IndexSource } from './track-index';

const t = (key: string, extra: Partial<ScannedTrack> = {}): ScannedTrack => {
  const parts = key.split('/');
  const name = parts.pop()!;
  return { key, name, folder: parts.join('/'), ...extra };
};

const source = (id: string, name: string, tracks: ScannedTrack[]): IndexSource => ({
  id,
  name,
  state: () => ({ albums: groupAlbums(tracks, name) }),
});

const koofr = source('koofr:/Music', 'Music', [
  // Artist/Album/track, as Nico's Koofr is laid out; tags carry the genre.
  t('Lola Ferro/Night Bus/01 Night Shift.mp3', { tags: { title: 'Night Shift', artist: 'Lola Ferro', genre: 'Deep House' }, bpm: 122 }),
  t('Lola Ferro/Night Bus/02 Last Stop.mp3', { tags: { title: 'Last Stop', artist: 'Lola Ferro', genre: 'deep house; Disco' }, bpm: 118 }),
  t('Kiko Brandt/Ink/03 Halfway.mp3', { tags: { title: 'Halfway', genre: 'Drum and Bass' }, bpm: 174 }),
  t('Kiko Brandt/Ink/04 Rinse.mp3', { bpm: null }),
]);
const local = source('local:Crate', 'Crate', [
  t('Crate/Café.flac', { tags: { title: 'Café', artist: 'Mira Okafor', genre: 'DnB' }, bpm: 172 }),
  t('Crate/Paper.mp3', { tags: { title: 'Paper', artist: 'Mira Okafor' }, genre: 'Disco', bpm: undefined }),
]);

describe('track index', () => {
  const index = buildTrackIndex([koofr, local]);

  it('flattens every crate into one list with genres resolved', () => {
    expect(index).toHaveLength(6);
    const rinse = index.find((x) => x.title === 'Rinse')!;
    expect(rinse).toMatchObject({ artist: 'Kiko Brandt', genres: [], genreKeys: [NO_GENRE_KEY], genreFrom: 'none' });
    expect(index.find((x) => x.title === 'Halfway')!.artist).toBe('Kiko Brandt'); // folder artist when untagged
    expect(index.find((x) => x.title === 'Paper')).toMatchObject({ genres: ['Disco'], genreFrom: 'mine', sourceName: 'Crate' });
    expect(new Set(index.map((x) => x.id)).size).toBe(6);
  });

  it('counts genres across sources, folding spellings, biggest first, No genre last', () => {
    expect(listGenres(index)).toEqual([
      { key: genreKey('Deep House'), name: 'Deep House', count: 2 },
      { key: genreKey('Disco'), name: 'Disco', count: 2 },
      { key: genreKey('Drum & Bass'), name: 'Drum and Bass', count: 2 },
      { key: NO_GENRE_KEY, name: NO_GENRE, count: 1 },
    ]);
  });

  it('filters by genre and text, sorts by BPM with unknowns last', () => {
    const dnb = queryTracks(index, { genre: genreKey('dnb'), text: '', sort: 'bpm' });
    expect(dnb.map((x) => x.title)).toEqual(['Café', 'Halfway']);
    expect(queryTracks(index, { genre: null, text: 'cafe okafor', sort: 'bpm' }).map((x) => x.title)).toEqual(['Café']);
    expect(queryTracks(index, { genre: null, text: 'disco', sort: 'bpm' }).map((x) => x.title)).toEqual(['Last Stop', 'Paper']);
    const all = queryTracks(index, { genre: null, text: '', sort: 'bpm' }).map((x) => x.bpm);
    expect(all).toEqual([118, 122, 172, 174, null, undefined]);
    expect(queryTracks(index, { genre: NO_GENRE_KEY, text: '', sort: 'bpm' }).map((x) => x.title)).toEqual(['Rinse']);
  });

  it('sorts nearest to the other deck and keeps only tracks in tempo reach', () => {
    const near = queryTracks(index, { genre: null, text: '', sort: 'nearest', peerBpm: 120 });
    expect(near.slice(0, 2).map((x) => x.bpm)).toEqual([122, 118]); // −1.6% beats +1.7%
    const reach = queryTracks(index, { genre: null, text: '', sort: 'artist', peerBpm: 120, inReachOnly: true });
    expect(reach.map((x) => x.title)).toEqual(['Last Stop', 'Night Shift']);
  });

  it('finds the same artist across crates', () => {
    const cafe = index.find((x) => x.title === 'Café')!;
    expect(sameArtist(index, cafe).map((x) => x.title).sort()).toEqual(['Café', 'Paper']);
  });
});

describe('track index: keys', () => {
  const keyed = source('k', 'Keys', [
    t('a.mp3', { tags: { title: 'Same' }, bpm: 120, musicKey: '8A' }),
    t('b.mp3', { tags: { title: 'Relative' }, bpm: 121, musicKey: '8B' }),
    t('c.mp3', { tags: { title: 'Step' }, bpm: 122, musicKey: '9A' }),
    t('d.mp3', { tags: { title: 'Clash' }, bpm: 123, musicKey: '3B' }),
    t('e.mp3', { tags: { title: 'Unknown' }, bpm: 124 }),
  ]);
  const index = buildTrackIndex([keyed]);

  it('keeps only keys that mix with the other deck, and searches by key', () => {
    const fits = queryTracks(index, { genre: null, text: '', sort: 'bpm', peerKey: '8A', keyFitsOnly: true });
    expect(fits.map((x) => x.title)).toEqual(['Same', 'Relative', 'Step']);
    expect(queryTracks(index, { genre: null, text: '', sort: 'bpm', keyFitsOnly: true })).toHaveLength(5); // no peer key: no filter
    expect(queryTracks(index, { genre: null, text: '3b', sort: 'bpm' }).map((x) => x.title)).toEqual(['Clash']);
    expect(index.find((x) => x.title === 'Unknown')!.musicKey).toBeUndefined();
  });
});

describe('track index: online genres by artist', () => {
  it('fills in only tracks with neither a tagged nor a chosen genre', () => {
    const before = buildTrackIndex([koofr, local]);
    expect(artistsWithoutGenre(before)).toEqual(['Kiko Brandt']); // Lola's tracks are all tagged
    const index = buildTrackIndex([koofr, local], {
      artistGenres: (a) => (a === 'Kiko Brandt' ? ['Drum and Bass'] : a === 'Lola Ferro' ? ['Disco'] : undefined),
    });
    expect(index.find((x) => x.title === 'Rinse')).toMatchObject({ genres: ['Drum and Bass'], genreFrom: 'online' });
    expect(index.find((x) => x.title === 'Halfway')).toMatchObject({ genres: ['Drum and Bass'], genreFrom: 'tags' });
    expect(index.find((x) => x.title === 'Paper')).toMatchObject({ genres: ['Disco'], genreFrom: 'mine' });
    expect(artistsWithoutGenre(index)).toEqual([]);
  });
});

describe('track index: source hints (YouTube)', () => {
  const yt = source('youtube:/playlist/PL1', 'Warm-up', [
    t('/playlist/PL1/aaaaaaaaaaa', { hint: { title: 'Night Shift', artist: 'Lola Ferro' } }),
    t('/playlist/PL1/bbbbbbbbbbb', { hint: { title: 'Halfway', artist: 'Kiko Brandt' }, tags: { title: 'Halfway (Edit)', genre: 'Garage' } }),
  ]);
  const index = buildTrackIndex([yt]);

  it("shows a video's artist and title before the file is read; real tags win once read", () => {
    expect(index.map((x) => [x.artist, x.title, x.genres])).toEqual([
      ['Kiko Brandt', 'Halfway (Edit)', ['Garage']],
      ['Lola Ferro', 'Night Shift', []],
    ]);
    expect(index[1].trackRef.source.tags).toBeUndefined(); // the scanned track, not the merged view
  });

  it('finds the rest of a crate, for a playlist that is all one genre', () => {
    expect(sameCrate(index, index[0])).toHaveLength(2);
  });
});
