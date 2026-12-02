import { describe, expect, it } from 'vitest';
import {
  FOLDER_ARTIST,
  VARIOUS_ARTISTS,
  baseTitle,
  folderArtist,
  folderTitle,
  groupAlbums,
  splitTrackNumber,
  type ScannedTrack,
} from './albums';
import { generatedCover, hashString } from './cover';

const t = (key: string, tags?: ScannedTrack['tags']): ScannedTrack => {
  const parts = key.split('/');
  const name = parts.pop()!;
  return { key, name, folder: parts.join('/'), tags };
};

describe('groupAlbums', () => {
  it('groups tagged tracks into albums, sorted by artist then title, tracks by number', () => {
    const albums = groupAlbums(
      [
        t('a/2.mp3', { album: 'Saltwater', artist: 'Mira Okafor', title: 'Two', track: 2 }),
        t('a/1.mp3', { album: 'Saltwater', artist: 'Mira Okafor', title: 'One', track: 1 }),
        t('b/x.mp3', { album: 'Ink Drop', artist: 'Kiko Brandt', title: 'X' }),
      ],
      'Music',
    );
    expect(albums.map((a) => [a.artist, a.title, a.kind])).toEqual([
      ['Kiko Brandt', 'Ink Drop', 'album'],
      ['Mira Okafor', 'Saltwater', 'album'],
    ]);
    expect(albums[1].tracks.map((x) => x.title)).toEqual(['One', 'Two']);
  });

  it('falls back to sub-folders as plain Folder cards, titled by file name', () => {
    const albums = groupAlbums([t('Downloads/b side.mp3'), t('Downloads/A Side.wav', null), t('root.mp3')], 'My crate');
    expect(albums.map((a) => [a.artist, a.title, a.kind])).toEqual([
      [FOLDER_ARTIST, 'Downloads', 'folder'],
      [FOLDER_ARTIST, 'My crate', 'folder'],
    ]);
    expect(albums[0].tracks.map((x) => x.title)).toEqual(['A Side', 'b side']);
  });

  it('reads Artist/Album folders: the parent folder is the artist, file numbers become track order', () => {
    const albums = groupAlbums(
      [
        t('Lola Ferro/Night Bus Tapes/10 Depot.wav'),
        t('Lola Ferro/Night Bus Tapes/02 - Fare Dodger.wav'),
        t('Lola Ferro/Night Bus Tapes/1. Last Stop.wav'),
      ],
      'Music',
    );
    expect(albums.map((a) => [a.artist, a.title, a.kind])).toEqual([['Lola Ferro', 'Night Bus Tapes', 'folder']]);
    expect(albums[0].tracks.map((x) => [x.track, x.title])).toEqual([
      [1, 'Last Stop'],
      [2, 'Fare Dodger'],
      [10, 'Depot'],
    ]);
  });

  it('keeps a compilation together and calls it Various artists', () => {
    const albums = groupAlbums(
      [t('c/1.mp3', { album: 'Mix', artist: 'A' }), t('c/2.mp3', { album: 'mix', artist: 'B' })],
      'x',
    );
    expect(albums).toHaveLength(1);
    expect(albums[0].artist).toBe(VARIOUS_ARTISTS);
  });

  it('uses the album artist and splits same-named albums in different folders', () => {
    const albums = groupAlbums(
      [
        t('one/1.mp3', { album: 'Greatest', artist: 'A' }),
        t('two/1.mp3', { album: 'Greatest', artist: 'B' }),
        t('three/1.mp3', { album: 'Live', albumArtist: 'Cardboard Kings', artist: 'feat. Someone' }),
      ],
      'x',
    );
    expect(albums.map((a) => a.artist)).toEqual(['A', 'B', 'Cardboard Kings']);
  });

  it('takes the cover from the first track that has one, and orders discs first', () => {
    const cover = { mime: 'image/png', data: new Uint8Array([1]) };
    const [album] = groupAlbums(
      [
        t('d/a.mp3', { album: 'D', title: 'd2t1', disc: 2, track: 1 }),
        t('d/b.mp3', { album: 'D', title: 'd1t2', disc: 1, track: 2, cover }),
        t('d/c.mp3', { album: 'D', title: 'untracked' }),
      ],
      'x',
    );
    expect(album.cover).toBe(cover);
    expect(album.tracks.map((x) => x.title)).toEqual(['d1t2', 'untracked', 'd2t1']);
  });

  it('is stable: the same tracks give the same ids and covers', () => {
    const tracks = [t('a/1.mp3', { album: 'S' })];
    expect(groupAlbums(tracks, 'x')[0]).toEqual(groupAlbums(tracks, 'x')[0]);
  });
});

describe('helpers', () => {
  it('baseTitle and folderTitle', () => {
    expect(baseTitle('Night Shift.mp3')).toBe('Night Shift');
    expect(baseTitle('.hidden')).toBe('.hidden');
    expect(folderTitle('a/b/', 'crate')).toBe('b');
    expect(folderTitle('', 'crate')).toBe('crate');
  });
});

describe('generatedCover', () => {
  it('is deterministic, uses tokens only and never paints the disc in the sleeve colour', () => {
    for (let i = 0; i < 200; i++) {
      const c = generatedCover(`seed ${i}`);
      expect(c).toEqual(generatedCover(`seed ${i}`));
      for (const colour of [c.bg, c.c1, c.c2, c.edge]) expect(colour).toMatch(/^--color-/);
      expect(c.c1).not.toBe(c.bg);
      expect(c.c2).not.toBe(c.bg);
      expect(c.r).toBeGreaterThanOrEqual(40);
      expect(c.bx + c.bw).toBeLessThan(220);
    }
  });

  it('gives folders plain paper tones', () => {
    expect(generatedCover('x', true).bg).toBe('--color-ground');
  });

  it('hashString spreads similar seeds', () => {
    expect(hashString('a')).not.toBe(hashString('b'));
  });
});

describe('splitTrackNumber', () => {
  it('splits a leading track number in the usual spellings', () => {
    expect(splitTrackNumber('01 Night Bus')).toEqual({ track: 1, title: 'Night Bus' });
    expect(splitTrackNumber('1. Night Bus')).toEqual({ track: 1, title: 'Night Bus' });
    expect(splitTrackNumber('07 - Night Bus')).toEqual({ track: 7, title: 'Night Bus' });
    expect(splitTrackNumber('12_Night Bus')).toEqual({ track: 12, title: 'Night Bus' });
  });

  it('leaves names alone that only are, or start with a longer, number', () => {
    expect(splitTrackNumber('1999')).toEqual({ title: '1999' });
    expect(splitTrackNumber('2024 Summer Mix')).toEqual({ title: '2024 Summer Mix' });
    expect(splitTrackNumber('Night Bus')).toEqual({ title: 'Night Bus' });
  });
});

describe('folderArtist', () => {
  it('reads the folder above the album folder, none at the top level', () => {
    expect(folderArtist('Music/Lola Ferro/Night Bus Tapes')).toBe('Lola Ferro');
    expect(folderArtist('Lola Ferro/Night Bus Tapes')).toBe('Lola Ferro');
    expect(folderArtist('Downloads')).toBeUndefined();
    expect(folderArtist('')).toBeUndefined();
  });
});
