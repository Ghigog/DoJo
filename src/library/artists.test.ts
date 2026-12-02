import { describe, expect, it } from 'vitest';
import { FOLDER_ARTIST, UNKNOWN_ARTIST, VARIOUS_ARTISTS, groupAlbums, type Album, type ScannedTrack } from './albums';
import { groupArtists } from './artists';

const fake = (artist: string, title = 'T'): { album: Album } => ({
  album: { id: `${artist}/${title}`, kind: 'album', artist, title, tracks: [], generated: {} as Album['generated'] },
});
const t = (key: string, tags?: ScannedTrack['tags']): ScannedTrack => {
  const parts = key.split('/');
  const name = parts.pop()!;
  return { key, name, folder: parts.join('/'), tags };
};

describe('groupArtists', () => {
  it('groups case-insensitively, sorts A–Z and puts compilations last', () => {
    const groups = groupArtists([fake('Bonobo', 'A'), fake('bonobo', 'B'), fake('Air'), fake(VARIOUS_ARTISTS)]);
    expect(groups.map((g) => [g.artist, g.albumCount, g.bucket])).toEqual([
      ['Air', 1, null],
      ['Bonobo', 2, null],
      [VARIOUS_ARTISTS, 1, 'various'],
    ]);
    expect(groups[1].id).toBe('bonobo');
    expect(groups[1].items.map((i) => i.album.title)).toEqual(['A', 'B']);
  });

  it('orders buckets Various, Unknown, Folder after real artists', () => {
    const groups = groupArtists([fake(FOLDER_ARTIST), fake(UNKNOWN_ARTIST), fake('Zed'), fake(VARIOUS_ARTISTS)]);
    expect(groups.map((g) => g.artist)).toEqual(['Zed', VARIOUS_ARTISTS, UNKNOWN_ARTIST, FOLDER_ARTIST]);
    expect(groups.map((g) => g.bucket)).toEqual([null, 'various', 'unknown', 'folder']);
  });

  it('keeps an untagged Artist/Album folder beside the artist’s tagged albums', () => {
    const albums = groupAlbums(
      [t('x/1.mp3', { album: 'Black Sands', artist: 'Bonobo', title: 'One' }), t('Bonobo/Live/a.mp3'), t('Bonobo/Live/b.mp3')],
      'Music',
    );
    const groups = groupArtists(albums.map((album) => ({ album })));
    expect(groups).toHaveLength(1);
    expect(groups[0].items.map((i) => i.album.title)).toEqual(albums.map((a) => a.title));
    expect(groups[0].tracks).toHaveLength(3);
  });
});
