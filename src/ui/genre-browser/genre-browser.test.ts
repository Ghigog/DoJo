import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeGenreSource } from './fake-genres';
import { EMPTY_TEXT, PREFS_KEY, ROW_LIMIT, createGenreBrowser, type GenreBrowserOptions } from './genre-browser';
import type { ScannedTrack } from '../../library/albums';
import { createArtistGenres } from '../../library/genre-lookup/artist-genres';

const track = (key: string, title: string, artist: string, genre: string | undefined, bpm: number | null | undefined): ScannedTrack => ({
  key,
  name: `${title}.mp3`,
  folder: key.split('/').slice(0, -1).join('/'),
  tags: { title, artist, ...(genre ? { genre } : {}) },
  bpm,
});

function memoryStorage() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
}

function setup(over: Partial<GenreBrowserOptions> = {}) {
  const koofr = createFakeGenreSource(
    [
      track('Lola/A/1.mp3', 'Night Shift', 'Lola Ferro', 'Deep House', 122),
      track('Lola/A/2.mp3', 'Last Stop', 'Lola Ferro', undefined, 118),
      track('Kiko/B/1.mp3', 'Halfway', 'Kiko Brandt', 'Drum & Bass', 174),
    ],
    { id: 'koofr', name: 'Koofr' },
  );
  const local = createFakeGenreSource([track('Crate/x.mp3', 'Café', 'Mira Okafor', 'DnB', 172)], { id: 'local', name: 'Crate' });
  const onLoad = vi.fn();
  const storage = memoryStorage();
  const browser = createGenreBrowser({ getSources: () => [koofr, local], getPeerBpm: () => null, onLoad, storage, ...over });
  document.body.append(browser.el);
  return { browser, koofr, local, onLoad, storage };
}

const chipNames = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLElement>('.dojo-genres-chip')].map((c) => c.querySelector('.dojo-genres-chip-name')!.textContent);
const titles = (el: HTMLElement) => [...el.querySelectorAll('.dojo-genres-name')].map((n) => n.textContent);
const chip = (el: HTMLElement, name: string) =>
  [...el.querySelectorAll<HTMLButtonElement>('.dojo-genres-chip')].find((c) => c.querySelector('.dojo-genres-chip-name')!.textContent === name)!;

afterEach(() => {
  document.body.replaceChildren();
});

describe('genre browser', () => {
  it('lists every crate as one list, with genre chips across sources', () => {
    const { browser } = setup();
    browser.open('B');
    expect(browser.isOpen()).toBe(true);
    expect(browser.el.querySelector('.dojo-genres-deck')!.textContent).toBe('→ Deck B');
    expect(chipNames(browser.el)).toEqual(['All', 'Drum & Bass', 'Deep House', 'No genre']);
    expect(titles(browser.el)).toEqual(['Last Stop', 'Night Shift', 'Café', 'Halfway']); // by BPM
    expect(document.activeElement).toBe(browser.el.querySelector('.dojo-genres-search'));
  });

  it('switches genre in one tap and remembers it', () => {
    const { browser, storage } = setup();
    browser.open('A');
    chip(browser.el, 'Drum & Bass').click();
    expect(titles(browser.el)).toEqual(['Café', 'Halfway']);
    expect(chip(browser.el, 'Drum & Bass').getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(storage.getItem(PREFS_KEY)!)).toMatchObject({ genre: 'drumandbass' });
    chip(browser.el, 'No genre').click();
    expect(titles(browser.el)).toEqual(['Last Stop']);
  });

  it('searches as you type', () => {
    const { browser } = setup();
    browser.open('A');
    const search = browser.el.querySelector<HTMLInputElement>('.dojo-genres-search')!;
    search.value = 'cafe';
    search.dispatchEvent(new Event('input'));
    expect(titles(browser.el)).toEqual(['Café']);
    search.value = 'zzz';
    search.dispatchEvent(new Event('input'));
    expect(browser.el.querySelector('.dojo-genres-status')!.textContent).toMatch(/No tracks match/);
  });

  it('loads a track into the deck it was opened for, then closes', () => {
    const { browser, onLoad } = setup();
    browser.open('B');
    browser.el.querySelector<HTMLButtonElement>('.dojo-genres-row')!.click();
    expect(onLoad).toHaveBeenCalledWith('B', expect.objectContaining({ sourceId: 'koofr' }));
    expect(onLoad.mock.calls[0][1].track.title).toBe('Last Stop');
    expect(browser.isOpen()).toBe(false);
  });

  it('sets a genre on one track, or on everything by its artist', async () => {
    const { browser, koofr } = setup();
    browser.open('A');
    chip(browser.el, 'No genre').click();
    browser.el.querySelector<HTMLButtonElement>('.dojo-genres-tag')!.click();
    const form = browser.el.querySelector<HTMLFormElement>('.dojo-genres-edit')!;
    form.querySelector<HTMLInputElement>('input')!.value = 'Disco';
    const all = [...form.querySelectorAll('button')].find((b) => b.textContent === 'All 2 by Lola Ferro')!;
    all.click();
    await vi.waitFor(() => expect(chipNames(browser.el)).toContain('Disco'));
    const lola = koofr.state().albums.flatMap((a) => a.tracks).filter((t) => t.artist === 'Lola Ferro');
    expect(lola.map((t) => t.source.genre)).toEqual(['Disco', 'Disco']);
    expect(chipNames(browser.el)).not.toContain('No genre');
  });

  it('offers BPM-aware sorting only when the other deck has a BPM', () => {
    let peer: number | null = null;
    const { browser } = setup({ getPeerBpm: () => peer });
    browser.open('A');
    const nearest = browser.el.querySelector<HTMLButtonElement>('[data-sort=nearest]')!;
    expect(nearest.disabled).toBe(true);
    expect(browser.el.querySelector<HTMLElement>('.dojo-genres-reach')!.hidden).toBe(true);
    browser.close();
    peer = 173;
    browser.open('A');
    nearest.click();
    expect(titles(browser.el).slice(0, 2).sort()).toEqual(['Café', 'Halfway']);
    browser.el.querySelector<HTMLButtonElement>('.dojo-genres-reach')!.click();
    expect(titles(browser.el)).toHaveLength(2);
  });

  it('says when there are no crates, caps long lists and closes on Escape', () => {
    const empty = createGenreBrowser({ getSources: () => [], getPeerBpm: () => null, onLoad: vi.fn(), storage: memoryStorage() });
    empty.open('A');
    expect(empty.el.querySelector('.dojo-genres-status')!.textContent).toBe(EMPTY_TEXT);

    const many = createFakeGenreSource(
      Array.from({ length: ROW_LIMIT + 5 }, (_, i) => track(`x/${i}.mp3`, `T${i}`, 'A', 'House', 100 + i)),
    );
    const big = createGenreBrowser({ getSources: () => [many], getPeerBpm: () => null, onLoad: vi.fn(), storage: memoryStorage() });
    document.body.append(big.el);
    big.open('A');
    expect(big.el.querySelectorAll('.dojo-genres-item')).toHaveLength(ROW_LIMIT);
    expect(big.el.querySelector('.dojo-genres-more')!.textContent).toMatch(`of ${ROW_LIMIT + 5}`);
    big.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(big.isOpen()).toBe(false);
  });

  it("shows keys, marks those that mix with the other deck's, and filters by them", () => {
    const keyed = createFakeGenreSource([
      { ...track('k/1.mp3', 'Same', 'A', 'House', 120), musicKey: '8A' },
      { ...track('k/2.mp3', 'Near', 'A', 'House', 121), musicKey: '9A' },
      { ...track('k/3.mp3', 'Clash', 'A', 'House', 122), musicKey: '3B' },
    ]);
    let peerKey: string | null = null;
    const browser = createGenreBrowser({
      getSources: () => [keyed],
      getPeerBpm: () => null,
      getPeerKey: () => peerKey,
      onLoad: vi.fn(),
      storage: memoryStorage(),
    });
    document.body.append(browser.el);
    browser.open('A');
    const keyFits = browser.el.querySelector<HTMLButtonElement>('.dojo-genres-keyfit')!;
    expect(keyFits.hidden).toBe(true);
    expect([...browser.el.querySelectorAll<HTMLElement>('.dojo-genres-key')].map((k) => k.dataset.match ?? '')).toEqual(['', '', '']);
    peerKey = '8A';
    browser.refresh();
    const marks = [...browser.el.querySelectorAll<HTMLElement>('.dojo-genres-key')].map((k) => `${k.textContent}:${k.dataset.match ?? ''}`);
    expect(marks).toEqual(['8A:same', '9A:near', '3B:']);
    expect(keyFits.hidden).toBe(false);
    expect(keyFits.textContent).toBe('Key fits 8A');
    keyFits.click();
    expect(titles(browser.el)).toEqual(['Same', 'Near']);
  });

  it('finds genres online for artists with untagged tracks, only when asked', async () => {
    const lookup = vi.fn(async (artist: string) => (artist === 'Lola Ferro' ? ['Disco'] : null));
    const artistGenres = createArtistGenres({ lookup, storage: memoryStorage(), sleep: async () => {} });
    const { browser } = setup({ artistGenres });
    browser.open('A');
    expect(lookup).not.toHaveBeenCalled();
    const bar = browser.el.querySelector<HTMLElement>('.dojo-genres-lookup')!;
    expect(bar.hidden).toBe(false);
    expect(bar.textContent).toMatch('1 artist has tracks with no genre');
    bar.querySelector<HTMLButtonElement>('.dojo-genres-lookup-go')!.click();
    await vi.waitFor(() => expect(bar.textContent).toMatch('Found genres for 1 of 1 artist.'));
    expect(lookup).toHaveBeenCalledWith('Lola Ferro', expect.anything());
    expect(chipNames(browser.el)).toEqual(['All', 'Drum & Bass', 'Deep House', 'Disco']);
    const tag = [...browser.el.querySelectorAll<HTMLElement>('.dojo-genres-tag')].find((t) => t.dataset.from === 'online')!;
    expect(tag.textContent).toBe('Disco');
    expect(bar.querySelector<HTMLElement>('.dojo-genres-lookup-go')!.hidden).toBe(true);
  });

  it('shows no lookup without an online source', () => {
    const { browser } = setup();
    browser.open('A');
    expect(browser.el.querySelector<HTMLElement>('.dojo-genres-lookup')!.hidden).toBe(true);
  });
});
