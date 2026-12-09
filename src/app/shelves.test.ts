import { describe, expect, it } from 'vitest';
import { loadShelves, onPlaylist, saveShelves, shelfCrates, SHELVES_KEY } from './shelves';

const memory = () => {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
};

const entries = [
  { crate: { id: 'koofr:/Music' }, stream: false },
  { crate: { id: 'local:1' }, stream: false },
  { crate: { id: 'yt:/playlist/mix' }, stream: true },
  { crate: { id: 'yt:/playlist/other' }, stream: true },
];
const isPlaylist = (e: (typeof entries)[number]) => e.stream;
const ids = (list: typeof entries) => list.map((e) => e.crate.id);

describe('shelves', () => {
  it('defaults both decks to the library', () => {
    expect(loadShelves(memory())).toEqual({ A: 'library', B: 'library' });
    expect(loadShelves(undefined)).toEqual({ A: 'library', B: 'library' });
  });

  it('remembers a playlist per deck', () => {
    const s = memory();
    saveShelves(s, { A: { playlist: 'yt:/playlist/mix' }, B: 'library' });
    expect(loadShelves(s)).toEqual({ A: { playlist: 'yt:/playlist/mix' }, B: 'library' });
  });

  it('reads junk as the library', () => {
    const s = memory();
    s.setItem(SHELVES_KEY, '{"A":{"playlist":3},"B":"x"}');
    expect(loadShelves(s)).toEqual({ A: 'library', B: 'library' });
    s.setItem(SHELVES_KEY, 'not json');
    expect(loadShelves(s)).toEqual({ A: 'library', B: 'library' });
  });

  it('keeps playlists out of the library', () => {
    expect(ids(shelfCrates(entries, 'library', isPlaylist))).toEqual(['koofr:/Music', 'local:1']);
    expect(onPlaylist(entries, 'library', isPlaylist)).toBe(false);
  });

  it('shows a playlist on its own', () => {
    expect(ids(shelfCrates(entries, { playlist: 'yt:/playlist/mix' }, isPlaylist))).toEqual(['yt:/playlist/mix']);
    expect(onPlaylist(entries, { playlist: 'yt:/playlist/mix' }, isPlaylist)).toBe(true);
  });

  it('falls back to the library when the playlist is not there', () => {
    expect(ids(shelfCrates(entries, { playlist: 'yt:/playlist/gone' }, isPlaylist))).toEqual(['koofr:/Music', 'local:1']);
    expect(onPlaylist(entries, { playlist: 'yt:/playlist/gone' }, isPlaylist)).toBe(false);
  });
});
