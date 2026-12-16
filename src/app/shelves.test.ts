import { describe, expect, it } from 'vitest';
import { extraCrates, loadShelves, saveShelves, shelfCrate, SHELVES_KEY, type Shelf } from './shelves';

const memory = () => {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
};

const entries: { id: string; kind: Shelf }[] = [
  { id: 'koofr:/Old', kind: 'cloud' },
  { id: 'local:1', kind: 'local' },
  { id: 'yt:/playlist/mix', kind: 'stream' },
  { id: 'koofr:/Music', kind: 'cloud' },
];
const kindOf = (e: (typeof entries)[number]) => e.kind;

describe('shelves', () => {
  it('defaults both decks to the samples', () => {
    expect(loadShelves(memory())).toEqual({ A: 'samples', B: 'samples' });
    expect(loadShelves(undefined)).toEqual({ A: 'samples', B: 'samples' });
  });

  it('remembers a shelf per deck', () => {
    const s = memory();
    saveShelves(s, { A: 'stream', B: 'cloud' });
    expect(loadShelves(s)).toEqual({ A: 'stream', B: 'cloud' });
  });

  it('reads the older library / playlist shelves as local / stream', () => {
    const s = memory();
    s.setItem(SHELVES_KEY, '{"A":{"playlist":"yt:/playlist/mix"},"B":"library"}');
    expect(loadShelves(s)).toEqual({ A: 'stream', B: 'local' });
  });

  it('reads junk as the samples', () => {
    const s = memory();
    s.setItem(SHELVES_KEY, '{"A":{"playlist":3},"B":"x"}');
    expect(loadShelves(s)).toEqual({ A: 'samples', B: 'samples' });
    s.setItem(SHELVES_KEY, 'not json');
    expect(loadShelves(s)).toEqual({ A: 'samples', B: 'samples' });
  });

  it('shows the newest crate of the shelf kind', () => {
    expect(shelfCrate(entries, 'cloud', kindOf)?.id).toBe('koofr:/Music');
    expect(shelfCrate(entries, 'stream', kindOf)?.id).toBe('yt:/playlist/mix');
    expect(shelfCrate(entries.slice(0, 1), 'local', kindOf)).toBeUndefined();
  });

  it('lists the older crates of a kind to drop', () => {
    expect(extraCrates(entries, 'cloud', kindOf).map((e) => e.id)).toEqual(['koofr:/Old']);
    expect(extraCrates(entries, 'local', kindOf)).toEqual([]);
  });
});
