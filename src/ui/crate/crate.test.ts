import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { READING_TEXT } from '../../library/bpm-chip';
import { EMPTY_TITLE, READING_CRATE_TEXT, createCrate, loadedToast, type Crate } from './crate';
import { createFakeCrate, createTrickleCrate, fakeTracks, singleArtistTracks, threeArtistTracks, TRICKLE_PROFILES } from './fake-crate';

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


  it('fills in album by album: blank sleeves at the back, new albums drop in, a tag says what is left', () => {
    const source = createTrickleCrate(fakeTracks().slice(0, 30), TRICKLE_PROFILES.cloud, { id: 'koofr', name: 'Koofr' });
    const { crate, q } = setup({ sources: [source] });
    crate.open();
    source.restart();
    expect(q('.dojo-crate').dataset.state).toBe('filling');
    expect(crate.el.querySelectorAll('.dojo-crate-card.is-ghost').length).toBe(3);
    expect(q('.dojo-crate-note').hidden).toBe(true);
    expect(q('.dojo-crate-progress-text').textContent).toBe('Finding tracks…');
    vi.advanceTimersByTime(1500);
    const first = crate.el.querySelectorAll('.dojo-crate-albums [role="option"]').length;
    expect(first).toBeGreaterThan(0);
    expect(q('.dojo-crate-progress-text').textContent).toMatch(/^(Finding tracks · \d+|Filling crate · \d+\/\d+)$/);
    // The albums already there don't drop again; the ones that arrive later do.
    expect(crate.el.querySelectorAll('.dojo-crate-card.is-new').length).toBeLessThanOrEqual(first);
    let dropping = 0;
    for (let t = 0; t < 2000; t += 100) {
      vi.advanceTimersByTime(100);
      dropping = Math.max(dropping, crate.el.querySelectorAll('.dojo-crate-card.is-new').length);
    }
    expect(crate.el.querySelectorAll('.dojo-crate-albums [role="option"]').length).toBeGreaterThan(first);
    expect(dropping).toBeGreaterThan(0);
    vi.advanceTimersByTime(10_000);
    expect(q('.dojo-crate').dataset.state).toBe('ready');
    expect(crate.el.querySelectorAll('.dojo-crate-card.is-ghost').length).toBe(0);
    expect(q('.dojo-crate-progress-text').textContent).toMatch(/^Reading BPM · \d+ to go$/);
    vi.advanceTimersByTime(600_000);
    expect(q('.dojo-crate-progress').hidden).toBe(true);
    source.stop();
  });

  it('opens a full crate without dropping its albums in', () => {
    const { crate } = setup();
    crate.open();
    expect(crate.el.querySelectorAll('.dojo-crate-card.is-new').length).toBe(0);
    expect(crate.el.querySelector<HTMLElement>('.dojo-crate-progress')!.hidden).toBe(true);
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

  it('with onEscape, Esc hands over at once, even with an album pulled out', () => {
    const onEscape = vi.fn();
    const { crate, key, keyOn } = setup({ onEscape });
    crate.open();
    key('Enter');
    vi.advanceTimersByTime(140);
    keyOn(document.activeElement!, 'Escape');
    expect(onEscape).toHaveBeenCalledTimes(1);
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

  it('a click inside does not close it; clicking a card pulls out the thumbed album, clicking again puts it back', () => {
    const { crate, key, stage } = setup();
    crate.open();
    key('ArrowUp'); // album 1 under the thumb
    const card = crate.el.querySelector<HTMLElement>('.dojo-crate-albums [role="option"]')!; // the back-most drawn card
    card.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    card.click();
    expect(crate.isOpen()).toBe(true);
    expect(crate.el.querySelector('.dojo-crate-card.is-pulled')!.id).toMatch(/card-1$/);
    // Clicking the pulled album (the sleeve) goes back to flicking through the albums.
    vi.advanceTimersByTime(140);
    crate.el.querySelector<HTMLElement>('.dojo-crate-sleeve')!.click();
    expect(stage.classList.contains('is-out')).toBe(false);
    vi.advanceTimersByTime(300);
    expect(stage.classList.contains('is-pulled')).toBe(false);
    expect(crate.isOpen()).toBe(true);
  });

  it('scrubs only over the crate and a click there pulls whichever album is showing', () => {
    const { crate, q, stage } = setup({ sources: [createFakeCrate(singleArtistTracks().filter((t) => /Tape Deck Summer|Boombox/.test(t.folder)))] });
    crate.open();
    const stack = q('.dojo-crate-albums');
    expect(stack.querySelectorAll('[role="option"]')).toHaveLength(2);
    const scrub = q('.dojo-crate-scrub');
    scrub.getBoundingClientRect = () => ({ top: 100, bottom: 300, height: 200, left: 0, right: 0, width: 0, x: 0, y: 100, toJSON() {} });
    const at = (type: string, clientY: number) => scrub.dispatchEvent(new MouseEvent(type, { clientY }));
    at('pointermove', 120);
    expect(stack.getAttribute('aria-activedescendant')).toMatch(/card-1$/);
    vi.advanceTimersByTime(1000); // resting changes nothing
    at('pointermove', 250);
    expect(stack.getAttribute('aria-activedescendant')).toMatch(/card-0$/);
    at('pointermove', 120);
    at('pointerleave', 150); // off through a side: the back album stays showing
    expect(stack.getAttribute('aria-activedescendant')).toMatch(/card-1$/);
    scrub.click();
    expect(stage.classList.contains('is-pulled')).toBe(true);
    expect(crate.el.querySelector('.dojo-crate-card.is-pulled')!.id).toMatch(/card-1$/);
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

  describe('right-click menus', () => {
    const buttonNamed = (c: Crate, text: string) => [...c.el.querySelectorAll('button')].find((b) => b.textContent === text)!;
    const removeBtn = (c: Crate) => c.el.querySelector<HTMLButtonElement>('.dojo-crate-list-remove')!;
    const press = (b: Element) => b.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    const rightClick = (b: Element) => b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));

    function withMenu() {
      const pick = vi.fn();
      const remove = vi.fn();
      const ctx = setup({
        actions: [
          {
            label: 'Cloud',
            onPress: vi.fn(),
            title: () => 'Cloud: Koofr',
            menu: () => ({
              title: 'Cloud',
              items: [
                { kind: 'choice', label: 'Koofr', checked: true, onPress: () => pick('koofr') },
                { kind: 'choice', label: 'Dropbox', disabled: true, note: 'Soon', onPress: () => pick('dropbox') },
                { kind: 'heading', label: 'Your Koofr crates' },
                { kind: 'remove', label: 'Music', onPress: remove },
              ],
            }),
          },
        ],
      });
      ctx.crate.open();
      return { ...ctx, pick, remove };
    }

    it('opens on right-click with the choices and the crates, and picks a source', () => {
      const { crate, pick } = withMenu();
      const cloud = buttonNamed(crate, 'Cloud');
      expect(cloud.getAttribute('aria-description')).toBe('Cloud: Koofr');
      rightClick(cloud);
      const list = crate.el.querySelector<HTMLElement>('.dojo-crate-list')!;
      expect(list.hidden).toBe(false);
      expect(cloud.getAttribute('aria-expanded')).toBe('true');
      const choices = [...list.querySelectorAll<HTMLButtonElement>('.dojo-crate-list-choice')];
      expect(choices.map((c) => c.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
      expect(choices[1].disabled).toBe(true);
      expect(list.textContent).toContain('Your Koofr crates');
      choices[0].click();
      expect(pick).toHaveBeenCalledWith('koofr');
      expect(list.hidden).toBe(true);
    });

    it('arms Remove on the first press, removes on the second and says so', () => {
      const { crate, remove } = withMenu();
      rightClick(buttonNamed(crate, 'Cloud'));
      expect(removeBtn(crate).getAttribute('aria-label')).toBe('Remove crate Music');
      press(removeBtn(crate));
      expect(removeBtn(crate).textContent).toBe('Remove?');
      expect(remove).not.toHaveBeenCalled();
      press(removeBtn(crate));
      expect(remove).toHaveBeenCalled();
      expect(crate.el.querySelector('.dojo-crate-toast')!.textContent).toBe('Removed Music.');
    });

    it('disarms after about 3 seconds; Esc closes only the menu, then the crate', () => {
      const { crate, keyOn, q, remove } = withMenu();
      rightClick(buttonNamed(crate, 'Cloud'));
      press(removeBtn(crate));
      vi.advanceTimersByTime(3100);
      expect(removeBtn(crate).textContent).toBe('Remove');
      keyOn(removeBtn(crate), 'Escape');
      expect(q('.dojo-crate-list').hidden).toBe(true);
      expect(crate.isOpen()).toBe(true);
      keyOn(q('.dojo-crate-albums'), 'Escape');
      expect(crate.isOpen()).toBe(false);
      expect(remove).not.toHaveBeenCalled();
    });

    it('a left click on the button runs it and closes the menu', () => {
      const { crate } = withMenu();
      const cloud = buttonNamed(crate, 'Cloud');
      rightClick(cloud);
      press(cloud);
      expect(crate.el.querySelector<HTMLElement>('.dojo-crate-list')!.hidden).toBe(true);
    });

    function withField(onSubmit: (text: string) => Promise<string | null>) {
      const ctx = setup({
        actions: [
          {
            label: 'Stream',
            onPress: vi.fn(),
            active: () => true,
            menu: () => ({
              title: 'Stream opens',
              items: [{ kind: 'field', label: 'YouTube link', submit: 'Set', busy: 'Reading…', onSubmit }],
            }),
          },
        ],
      });
      return ctx;
    }
    const submit = (crate: Crate, text: string) => {
      const input = crate.el.querySelector<HTMLInputElement>('.dojo-crate-list-input')!;
      input.value = text;
      input.form!.dispatchEvent(new Event('submit', { cancelable: true }));
      return input;
    };

    it('openMenu opens the crate and the menu, focused on its link field; the action shows pressed', () => {
      const { crate } = withField(vi.fn(async () => null));
      crate.openMenu('Stream');
      expect(crate.isOpen()).toBe(true);
      expect(crate.el.querySelector<HTMLElement>('.dojo-crate-list')!.hidden).toBe(false);
      expect(document.activeElement).toBe(crate.el.querySelector('.dojo-crate-list-input'));
      expect(buttonNamed(crate, 'Stream').getAttribute('aria-pressed')).toBe('true');
    });

    it('a field shows the error it resolves to, and closes the menu on null', async () => {
      let answer: string | null = 'Not a link';
      const onSubmit = vi.fn(async () => answer);
      const { crate } = withField(onSubmit);
      crate.openMenu('Stream');
      submit(crate, '  nope ');
      expect(crate.el.querySelector('.dojo-crate-list-message')!.textContent).toBe('Reading…');
      await vi.runAllTimersAsync();
      expect(onSubmit).toHaveBeenCalledWith('nope');
      expect(crate.el.querySelector('.dojo-crate-list-message')!.textContent).toBe('Not a link');
      answer = null;
      submit(crate, 'https://youtu.be/list');
      await vi.runAllTimersAsync();
      expect(crate.el.querySelector<HTMLElement>('.dojo-crate-list')!.hidden).toBe(true);
    });

    it('keeps what is typed when the crate re-renders, and typing does not flip the crate', () => {
      const { crate } = withField(vi.fn(async () => null));
      crate.openMenu('Stream');
      const input = crate.el.querySelector<HTMLInputElement>('.dojo-crate-list-input')!;
      input.value = 'half a li';
      crate.refresh();
      expect(crate.el.querySelector<HTMLInputElement>('.dojo-crate-list-input')).toBe(input);
      expect(input.value).toBe('half a li');
      const ev = new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true });
      input.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(false);
    });
  });

  it('offers tags above the crate', () => {
    const onPress = vi.fn();
    const { crate, q, key } = setup({ tags: [{ label: 'Genres', onPress }] });
    crate.open();
    const tag = q('.dojo-crate-tag');
    expect(tag.textContent).toBe('Genres');
    tag.click();
    expect(onPress).toHaveBeenCalled();
    key('Enter');
    expect(q('.dojo-crate-tags').classList.contains('is-away')).toBe(true);
  });

  it('hides a tag while its hidden() is true', () => {
    let away = true;
    const { crate, q } = setup({ tags: [{ label: 'Library', onPress: vi.fn(), hidden: () => away }] });
    crate.open();
    expect(q('.dojo-crate-tag').hidden).toBe(true);
    away = false;
    crate.refresh();
    expect(q('.dojo-crate-tag').hidden).toBe(false);
  });

  describe('albums, artist by artist', () => {
    const tabs = (c: Crate) =>
      [...c.el.querySelectorAll('.dojo-crate-albums [role="option"]')]
        .reverse()
        .map((card) => card.querySelector('.dojo-crate-tab-name')?.textContent ?? null);

    it('shows every album with its artist, artists A–Z, each artist\'s albums together; the first carries a tab', () => {
      const { crate } = setup({ sources: [createFakeCrate(threeArtistTracks())] });
      crate.open();
      const cards = [...crate.el.querySelectorAll('.dojo-crate-albums [role="option"]')].reverse();
      const artists = cards.map((c) => c.querySelector('.dojo-crate-artist')!.textContent);
      expect(artists).toEqual([
        'Cardboard Kings',
        'Cardboard Kings',
        'Dot Matrix Duo',
        'Dot Matrix Duo',
        'Glue Gun Girls',
        'Glue Gun Girls',
        'Various artists',
      ]);
      expect(tabs(crate)).toEqual(['Cardboard Kings', null, 'Dot Matrix Duo', null, 'Glue Gun Girls', null, 'Various artists']);
      expect(crate.el.querySelector('.dojo-crate-tab[data-bucket="various"]')).not.toBeNull();
      expect(crate.el.querySelector('.dojo-crate-albums')!.getAttribute('aria-label')).toContain('7 albums');
      expect(crate.el.querySelector('.dojo-crate-artists')).toBeNull();
    });

    it('show(sourceId) opens on that crate\'s first album', () => {
      const other = createFakeCrate(threeArtistTracks(), { id: 'other', name: 'Other' });
      const { crate, q } = setup({ sources: [createFakeCrate(singleArtistTracks()), other] });
      crate.show('other');
      expect(crate.isOpen()).toBe(true);
      const id = q('.dojo-crate-albums').getAttribute('aria-activedescendant')!;
      expect(crate.el.querySelector(`#${id} .dojo-crate-artist`)!.textContent).toBe('Cardboard Kings');
    });
  });
});
