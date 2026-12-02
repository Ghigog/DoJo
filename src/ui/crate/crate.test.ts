import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { READING_TEXT } from '../../library/bpm-chip';
import { EMPTY_TITLE, READING_CRATE_TEXT, createCrate, loadedToast, type Crate } from './crate';
import { createFakeCrate, singleArtistTracks, threeArtistTracks } from './fake-crate';

let crate: Crate | null = null;

function setup(opts: Partial<Parameters<typeof createCrate>[0]> = {}) {
  const source = createFakeCrate(singleArtistTracks());
  const onLoad = vi.fn();
  const onClose = vi.fn();
  crate = createCrate({ side: 'A', sources: [source], getPeerBpm: () => 126, onLoad, onClose, ...opts });
  document.body.append(crate.el);
  const q = <T extends Element = HTMLElement>(sel: string) => crate!.el.querySelector<T & HTMLElement>(sel)!;
  const stage = q('.dojo-crate');
  const key = (k: string) => q('.dojo-crate-albums').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  const keyOn = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  return { crate, source, onLoad, onClose, q, key, keyOn, stage };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  crate?.destroy();
  crate = null;
  vi.useRealTimers();
});

describe('createCrate', () => {
  it('starts hidden and opens as a listbox of album cards with focus', () => {
    const { crate, q, stage } = setup();
    expect(stage.hidden).toBe(true);
    crate.open();
    expect(crate.isOpen()).toBe(true);
    const stack = q('.dojo-crate-albums');
    expect(stack.getAttribute('role')).toBe('listbox');
    expect(document.activeElement).toBe(stack);
    const cards = crate.el.querySelectorAll('.dojo-crate-albums [role="option"]');
    expect(cards.length).toBe(4);
    expect(stage.dataset.side).toBe('A');
  });


  it('prints no hint caption under the opened crate', () => {
    const { crate } = setup();
    crate.open();
    expect(crate.el.querySelector('.dojo-crate-hint')).toBeNull();
    expect(crate.el.textContent).not.toContain('Run your thumb');
  });
  it('shows album BPM chips against the other deck', () => {
    const { crate } = setup();
    crate.open();
    const chips = [...crate.el.querySelectorAll<HTMLElement>('.dojo-crate-card .dojo-crate-chip')];
    expect(chips.every((c) => c.textContent)).toBe(true);
    expect(chips.some((c) => c.dataset.kind === 'fit')).toBe(true);
  });

  it('thumbs the front album when the pointer reaches or leaves the bottom of the scrub box', () => {
    const { crate, q } = setup();
    crate.open();
    const scrub = q('.dojo-crate-scrub');
    scrub.getBoundingClientRect = () => ({ top: 100, bottom: 300, height: 200, left: 0, right: 0, width: 0, x: 0, y: 100, toJSON() {} });
    const stack = q('.dojo-crate-albums');
    const at = (type: string, clientY: number) => scrub.dispatchEvent(new MouseEvent(type, { clientY }));
    at('pointermove', 100);
    const back = stack.getAttribute('aria-activedescendant');
    at('pointermove', 299);
    const front = stack.getAttribute('aria-activedescendant');
    expect(front).not.toBe(back);
    at('pointermove', 200);
    at('pointerleave', 320);
    expect(stack.getAttribute('aria-activedescendant')).toBe(front);
    expect(crate.el.querySelector('.dojo-crate-albums [aria-selected="true"]')?.id).toBe(front);
    at('pointerleave', 50);
    expect(stack.getAttribute('aria-activedescendant')).toBe(back);
  });

  it('flips with the arrow keys and pulls one out with Enter', () => {
    const { crate, key, q, source, stage } = setup();
    crate.open();
    const stack = q('.dojo-crate-albums');
    expect(stack.getAttribute('aria-activedescendant')).toMatch(/card-0$/);
    key('ArrowUp');
    key('ArrowRight');
    expect(stack.getAttribute('aria-activedescendant')).toMatch(/card-2$/);
    key('ArrowDown');
    expect(stack.getAttribute('aria-activedescendant')).toMatch(/card-1$/);
    key('Enter');
    expect(stage.classList.contains('is-pulled')).toBe(true);
    expect(q('.dojo-crate-sleeve').classList.contains('is-shown')).toBe(true);
    expect(source.focused).toHaveLength(1);
    // Tapes come out 140 ms later and take focus.
    expect(stage.classList.contains('is-out')).toBe(false);
    vi.advanceTimersByTime(140);
    expect(stage.classList.contains('is-out')).toBe(true);
    expect(document.activeElement?.classList.contains('dojo-crate-tape')).toBe(true);
  });

  it('steps tapes with ↓/↑ and loads the raised one with Enter, then puts the album back', () => {
    const { crate, key, keyOn, onLoad, stage } = setup();
    crate.open();
    key('Enter');
    vi.advanceTimersByTime(140);
    keyOn(document.activeElement!, 'ArrowDown');
    const raised = crate.el.querySelector<HTMLElement>('.dojo-crate-tape.is-raised')!;
    expect(document.activeElement).toBe(raised);
    raised.click();
    expect(onLoad).toHaveBeenCalledTimes(1);
    const pick = onLoad.mock.calls[0][0];
    expect(pick.track).toBe(pick.album.tracks[1]);
    expect(crate.el.querySelector('.dojo-crate-toast')!.textContent).toBe(loadedToast(pick.track.title, 'A'));
    expect(stage.classList.contains('is-out')).toBe(false);
    vi.advanceTimersByTime(260);
    expect(stage.classList.contains('is-pulled')).toBe(false);
    expect(crate.isOpen()).toBe(true);
  });

  it('closes after a load when asked, leaving the toast up', () => {
    const { crate, key, keyOn, stage } = setup({ closeOnLoad: true });
    crate.open();
    key('Enter');
    vi.advanceTimersByTime(140);
    keyOn(document.activeElement!, 'Enter');
    (document.activeElement as HTMLElement).click();
    expect(crate.isOpen()).toBe(false);
    expect(stage.hidden).toBe(true);
    expect(crate.el.querySelector('.dojo-crate-toast')!.classList.contains('is-shown')).toBe(true);
  });

  it('labels tapes with their BPM chip and READING… while unknown', () => {
    const { crate, key } = setup();
    crate.open();
    key('ArrowUp'); // Cardboard Kings · Tape Deck Summer: its last track is still reading
    key('Enter');
    vi.advanceTimersByTime(140);
    const chips = [...crate.el.querySelectorAll<HTMLElement>('.dojo-crate-tape-chip')].map((c) => c.textContent);
    expect(chips.at(-1)).toBe(READING_TEXT);
    expect(chips.some((c) => /· (MATCH|OUT|[+−]\d)/.test(c ?? ''))).toBe(true);
    const tape = crate.el.querySelector('.dojo-crate-tape')!;
    expect(tape.getAttribute('aria-label')).toMatch(/^Load .+ into deck A$/);
  });

  it('Esc puts the album back, a second Esc closes and returns focus', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const { crate, key, keyOn, onClose, stage } = setup();
    crate.open();
    key('Enter');
    vi.advanceTimersByTime(140);
    keyOn(document.activeElement!, 'Escape');
    expect(stage.classList.contains('is-out')).toBe(false);
    vi.advanceTimersByTime(260);
    expect(crate.isOpen()).toBe(true);
    key('Escape');
    expect(crate.isOpen()).toBe(false);
    expect(onClose).toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('a click outside puts a pulled album back, then closes the crate', () => {
    const { crate, key, stage } = setup();
    crate.open();
    key('Enter');
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(crate.isOpen()).toBe(true);
    vi.advanceTimersByTime(260);
    expect(stage.classList.contains('is-pulled')).toBe(false);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(crate.isOpen()).toBe(false);
  });

  it('toggles from its opener: a press on the opener is not an outside click', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    const { crate } = setup();
    crate.toggle(opener);
    opener.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(crate.isOpen()).toBe(true);
    crate.toggle(opener);
    expect(crate.isOpen()).toBe(false);
    opener.remove();
  });

  it('a click inside does not close it; clicking a card pulls it out', () => {
    const { crate } = setup();
    crate.open();
    const card = crate.el.querySelector<HTMLElement>('.dojo-crate-albums [role="option"]')!; // the back-most drawn card
    card.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    card.click();
    expect(crate.isOpen()).toBe(true);
    expect(card.classList.contains('is-pulled')).toBe(true);
  });

  it('mirrors per deck and shows the reading, error and empty states', () => {
    const { crate, q, stage } = setup({ side: 'B', sources: [createFakeCrate([], { status: 'scanning' })] });
    crate.open();
    expect(stage.dataset.side).toBe('B');
    expect(stage.dataset.state).toBe('reading');
    expect(q('.dojo-crate-note-title').textContent).toBe(READING_CRATE_TEXT);
    crate.setSources([createFakeCrate([], { status: 'error', error: 'Nope.' })]);
    expect(stage.dataset.state).toBe('error');
    expect(q('.dojo-crate-note-text').textContent).toBe('Nope.');
    crate.setSources([]);
    expect(q('.dojo-crate-note-title').textContent).toBe(EMPTY_TITLE);
  });

  it('says a note on paper', () => {
    const { crate } = setup();
    crate.say('That folder has no tracks.');
    const toast = crate.el.querySelector<HTMLElement>('.dojo-crate-toast')!;
    expect(toast.textContent).toBe('That folder has no tracks.');
    expect(toast.dataset.kind).toBe('note');
    expect(toast.getAttribute('role')).toBe('status');
  });

  it('offers its actions as buttons', () => {
    const onPress = vi.fn();
    const { crate } = setup({ actions: [{ label: 'Add', onPress }] });
    crate.open();
    const button = [...crate.el.querySelectorAll('button')].find((b) => b.textContent === 'Add')!;
    button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(onPress).toHaveBeenCalled();
    expect(crate.isOpen()).toBe(true);
  });

  it('updates when the library fills in and keeps the thumbed album', () => {
    const { crate, key, source, q } = setup();
    crate.open();
    key('ArrowUp');
    const before = q('.dojo-crate-albums').getAttribute('aria-activedescendant');
    const tracks = singleArtistTracks().map((t) => ({ ...t, bpm: 126 }));
    source.setTracks(tracks);
    expect(q('.dojo-crate-albums').getAttribute('aria-activedescendant')).toBe(before);
    const chips = [...crate.el.querySelectorAll<HTMLElement>('.dojo-crate-card .dojo-crate-chip')];
    expect(chips.every((c) => c.dataset.kind === 'fit')).toBe(true);
  });

  describe('Crates card', () => {
    const press = (b: Element) => b.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    const buttonNamed = (c: Crate, text: string) => [...c.el.querySelectorAll('button')].find((b) => b.textContent === text)!;
    const removeBtn = (c: Crate) => c.el.querySelector<HTMLButtonElement>('.dojo-crate-list-remove')!;

    it('shows the Crates button only with onRemove and at least one source', () => {
      const none = setup();
      expect(buttonNamed(none.crate, 'Crates')).toBeUndefined();
      none.crate.destroy();
      const { crate } = setup({ onRemove: vi.fn() });
      crate.open();
      expect(buttonNamed(crate, 'Crates').hidden).toBe(false);
      crate.setSources([]);
      expect(buttonNamed(crate, 'Crates').hidden).toBe(true);
      expect(crate.el.querySelector('.dojo-crate-note-title')!.textContent).toBe(EMPTY_TITLE);
    });

    it('arms on the first press, removes on the second and says so', () => {
      const onRemove = vi.fn();
      const { crate, source } = setup({ onRemove });
      crate.open();
      press(buttonNamed(crate, 'Crates'));
      const list = crate.el.querySelector<HTMLElement>('.dojo-crate-list')!;
      expect(list.hidden).toBe(false);
      expect(list.textContent).toContain('Your crates');
      expect(removeBtn(crate).getAttribute('aria-label')).toBe(`Remove crate ${source.name}`);
      press(removeBtn(crate));
      expect(removeBtn(crate).textContent).toBe('Remove?');
      expect(onRemove).not.toHaveBeenCalled();
      press(removeBtn(crate));
      expect(onRemove).toHaveBeenCalledWith(source);
      expect(crate.el.querySelector('.dojo-crate-toast')!.textContent).toBe(`Removed ${source.name}.`);
    });

    it('disarms after about 3 seconds and on Esc, which first closes only the card', () => {
      const onRemove = vi.fn();
      const { crate, keyOn, q } = setup({ onRemove });
      crate.open();
      press(buttonNamed(crate, 'Crates'));
      press(removeBtn(crate));
      vi.advanceTimersByTime(3100);
      expect(removeBtn(crate).textContent).toBe('Remove');
      press(removeBtn(crate));
      keyOn(removeBtn(crate), 'Escape');
      expect(q('.dojo-crate-list').hidden).toBe(true);
      expect(crate.isOpen()).toBe(true);
      keyOn(q('.dojo-crate-albums'), 'Escape');
      expect(crate.isOpen()).toBe(false);
      expect(onRemove).not.toHaveBeenCalled();
    });
  });

  describe('artist level', () => {
    const multi = () => setup({ sources: [createFakeCrate(threeArtistTracks())] });
    const names = (c: Crate) => [...c.el.querySelectorAll('.dojo-crate-artists .dojo-crate-divider')].reverse();
    const artistKey = (c: Crate, k: string) =>
      c.el.querySelector('.dojo-crate-artists')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    const albumCards = (c: Crate) => c.el.querySelectorAll('.dojo-crate-albums [role="option"]');

    it('opens on divider cards A–Z with the compilation last on a hatched tab, each with album count and chip', () => {
      const { crate } = multi();
      crate.open();
      const cards = names(crate);
      expect(cards.map((c) => c.querySelector('.dojo-crate-divider-name')!.textContent)).toEqual([
        'Cardboard Kings',
        'Dot Matrix Duo',
        'Glue Gun Girls',
        'Various artists',
      ]);
      expect(cards.map((c) => (c as HTMLElement).dataset.bucket)).toEqual([undefined, undefined, undefined, 'various']);
      expect(cards[0].querySelector('.dojo-crate-divider-count')!.textContent).toBe('2 albums');
      expect(cards[3].querySelector('.dojo-crate-divider-count')!.textContent).toBe('1 album');
      expect(cards.every((c) => c.querySelector('.dojo-crate-chip')!.textContent)).toBe(true);
      expect(cards[0].getAttribute('aria-label')).toMatch(/^Cardboard Kings, 2 albums, /);
      expect(crate.el.querySelector('.dojo-crate-artists')!.getAttribute('aria-label')).toContain('4 artists');
      expect(document.activeElement).toBe(crate.el.querySelector('.dojo-crate-artists'));
      expect(crate.el.querySelector<HTMLElement>('.dojo-crate-back')!.hidden).toBe(true);
    });

    it('opens an artist into a smaller album crate with a back tag; Esc steps back one level at a time', () => {
      const { crate, key, keyOn, onClose, stage } = multi();
      crate.open();
      artistKey(crate, 'ArrowUp'); // Dot Matrix Duo
      artistKey(crate, 'Enter');
      expect(stage.classList.contains('is-nested')).toBe(true);
      expect(albumCards(crate).length).toBe(2);
      const back = crate.el.querySelector<HTMLButtonElement>('.dojo-crate-back')!;
      expect(back.hidden).toBe(false);
      expect(back.textContent).toBe('‹ All artists · Dot Matrix Duo');
      expect(crate.el.querySelector('.dojo-crate-albums')!.getAttribute('aria-label')).toContain('Dot Matrix Duo: 2 albums');
      expect(document.activeElement).toBe(crate.el.querySelector('.dojo-crate-albums'));
      key('Enter');
      vi.advanceTimersByTime(140);
      keyOn(document.activeElement!, 'Escape'); // tapes → albums
      vi.advanceTimersByTime(260);
      expect(stage.classList.contains('is-pulled')).toBe(false);
      expect(stage.classList.contains('is-nested')).toBe(true);
      key('Escape'); // albums → artists, with Dot Matrix Duo under the thumb and focused
      const artists = crate.el.querySelector<HTMLElement>('.dojo-crate-artists')!;
      expect(stage.classList.contains('is-nested')).toBe(false);
      expect(document.activeElement).toBe(artists);
      expect(artists.getAttribute('aria-activedescendant')).toMatch(/artist-1$/);
      expect(crate.isOpen()).toBe(true);
      vi.advanceTimersByTime(400);
      artistKey(crate, 'Escape');
      expect(crate.isOpen()).toBe(false);
      expect(onClose).toHaveBeenCalled();
    });

    it('the back tag is a button that returns to the artists', () => {
      const { crate, stage } = multi();
      crate.open();
      artistKey(crate, 'Enter');
      crate.el.querySelector<HTMLButtonElement>('.dojo-crate-back')!.click();
      expect(stage.classList.contains('is-nested')).toBe(false);
      expect(document.activeElement).toBe(crate.el.querySelector('.dojo-crate-artists'));
    });

    it('a click outside closes an open artist when no album is pulled', () => {
      const { crate } = multi();
      crate.open();
      artistKey(crate, 'Enter');
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      expect(crate.isOpen()).toBe(false);
    });

    it('skips the artist level when every album shares one artist', () => {
      const { crate, stage } = setup();
      crate.open();
      expect(albumCards(crate).length).toBe(4);
      expect(stage.classList.contains('is-single')).toBe(true);
      expect(crate.el.querySelector<HTMLElement>('.dojo-crate-back')!.hidden).toBe(true);
      expect(document.activeElement).toBe(crate.el.querySelector('.dojo-crate-albums'));
    });

    it('shows a tempo-blue artist chip, loads a tape from inside, and reopens on the artists', () => {
      // The other deck plays at a tempo one of Cardboard Kings' tracks fits.
      const peerBpm = threeArtistTracks().find((t) => t.tags?.artist === 'Cardboard Kings' && t.bpm)!.bpm as number;
      const { crate, onLoad, key, stage } = setup({ sources: [createFakeCrate(threeArtistTracks())], getPeerBpm: () => peerBpm });
      crate.open();
      const chip = () => crate.el.querySelector<HTMLElement>('.dojo-crate-artists .dojo-crate-divider:last-child .dojo-crate-chip')!;
      expect(['fit', 'match']).toContain(chip().dataset.kind);
      artistKey(crate, 'Enter');
      key('Enter');
      vi.advanceTimersByTime(140);
      (document.activeElement as HTMLElement).click();
      expect(onLoad).toHaveBeenCalledTimes(1);
      expect(crate.el.querySelector<HTMLElement>('.dojo-crate-toast')!.dataset.kind).toBe('loaded');
      vi.advanceTimersByTime(260);
      crate.close();
      crate.open();
      expect(stage.classList.contains('is-nested')).toBe(false);
      expect(crate.el.querySelector('.dojo-crate-artists')!.getAttribute('aria-activedescendant')).toMatch(/artist-0$/);
    });

    it('steps back to the artists when the open artist disappears from the library', () => {
      const source = createFakeCrate(threeArtistTracks());
      const { crate, stage } = setup({ sources: [source] });
      crate.open();
      artistKey(crate, 'ArrowUp'); // Dot Matrix Duo
      artistKey(crate, 'Enter');
      expect(stage.classList.contains('is-nested')).toBe(true);
      source.setTracks(threeArtistTracks().filter((t) => t.tags?.artist !== 'Dot Matrix Duo'));
      expect(stage.classList.contains('is-nested')).toBe(false);
      expect(crate.el.querySelectorAll('.dojo-crate-artists [role="option"]').length).toBe(3);
    });

    it('keeps the open artist when the library fills in', () => {
      const source = createFakeCrate(threeArtistTracks());
      const { crate, stage } = setup({ sources: [source] });
      crate.open();
      artistKey(crate, 'Enter');
      source.setTracks(threeArtistTracks().map((t) => ({ ...t, bpm: 126 })));
      expect(stage.classList.contains('is-nested')).toBe(true);
      expect(albumCards(crate).length).toBe(2);
    });
  });
});
