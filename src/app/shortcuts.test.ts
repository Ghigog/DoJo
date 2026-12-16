import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createShortcuts, resolveShortcut, SHORTCUTS, type ShortcutDeck } from './shortcuts';

const key = (k: string, extra: Record<string, unknown> = {}) => ({ key: k, ...extra });

describe('resolveShortcut', () => {
  it('maps keys to actions', () => {
    expect(resolveShortcut(key('1'))).toEqual({ type: 'selectDeck', deck: 'A' });
    expect(resolveShortcut(key('2'))).toEqual({ type: 'selectDeck', deck: 'B' });
    expect(resolveShortcut(key(' '))).toEqual({ type: 'togglePlay' });
    expect(resolveShortcut(key('S'))).toEqual({ type: 'cue' });
    expect(resolveShortcut(key('X'))).toEqual({ type: 'jumpToCue' });
    expect(resolveShortcut(key('p'))).toEqual({ type: 'autoMix' });
    expect(resolveShortcut(key('v'))).toEqual({ type: 'survival' });
    expect(resolveShortcut(key('b'))).toEqual({ type: 'battle' });
    expect(resolveShortcut(key('o'))).toEqual({ type: 'coop' });
    expect(resolveShortcut(key('-'))).toEqual({ type: 'sync' });
    expect(resolveShortcut(key('a'))).toEqual({ type: 'glide', target: 'crossfader', direction: -1, fast: false });
    expect(resolveShortcut(key('ArrowLeft'))).toEqual({ type: 'selectDeck', deck: 'A' });
    expect(resolveShortcut(key('d'))).toEqual({ type: 'glide', target: 'crossfader', direction: 1, fast: false });
    expect(resolveShortcut(key('A', { shiftKey: true }))).toEqual({ type: 'glide', target: 'crossfader', direction: -1, fast: true });
    // Alt / Option snaps; a Mac types 'å' for Option+A, so the physical key decides.
    expect(resolveShortcut(key('å', { code: 'KeyA', altKey: true }))).toEqual({ type: 'snap', target: 'crossfader', direction: -1 });
    expect(resolveShortcut(key('d', { code: 'KeyD', altKey: true }))).toEqual({ type: 'snap', target: 'crossfader', direction: 1 });
    expect(resolveShortcut(key('ArrowUp', { altKey: true }))).toEqual({ type: 'snap', target: 'volume', direction: 1 });
    expect(resolveShortcut(key('˜', { code: 'KeyN', altKey: true, shiftKey: true }))).toEqual({ type: 'snap', target: 'low', direction: -1 });
    expect(resolveShortcut(key('q'))).toEqual({ type: 'flattenEq', deck: 'A' });
    expect(resolveShortcut(key('E', { shiftKey: true }))).toEqual({ type: 'flattenEq', deck: 'B' });
    expect(resolveShortcut(key('œ', { code: 'KeyQ', altKey: true }))).toEqual({ type: 'flattenEq', deck: 'A' });
    expect(resolveShortcut(key('ArrowRight'))).toEqual({ type: 'selectDeck', deck: 'B' });
    expect(resolveShortcut(key('ArrowUp'))).toEqual({ type: 'glide', target: 'volume', direction: 1, fast: false });
    expect(resolveShortcut(key('ArrowDown'))).toEqual({ type: 'glide', target: 'volume', direction: -1, fast: false });
    expect(resolveShortcut(key('u'))).toEqual({ type: 'glide', target: 'high', direction: -1, fast: false });
    expect(resolveShortcut(key('I'))).toEqual({ type: 'glide', target: 'high', direction: 1, fast: false });
    expect(resolveShortcut(key('j'))).toEqual({ type: 'glide', target: 'mid', direction: -1, fast: false });
    expect(resolveShortcut(key('k'))).toEqual({ type: 'glide', target: 'mid', direction: 1, fast: false });
    expect(resolveShortcut(key('n'))).toEqual({ type: 'glide', target: 'low', direction: -1, fast: false });
    expect(resolveShortcut(key('m'))).toEqual({ type: 'glide', target: 'low', direction: 1, fast: false });
    expect(resolveShortcut(key('N', { shiftKey: true }))).toEqual({ type: 'glide', target: 'low', direction: -1, fast: true });
    expect(resolveShortcut(key('c'))).toEqual({ type: 'centre' });
    expect(resolveShortcut(key('l'))).toEqual({ type: 'phones' });
    expect(resolveShortcut(key(','))).toEqual({ type: 'nudge', direction: -1 });
    expect(resolveShortcut(key('.'))).toEqual({ type: 'nudge', direction: 1 });
    expect(resolveShortcut(key('?'))).toEqual({ type: 'sheet' });
    expect(resolveShortcut(key('g'))).toEqual({ type: 'genres' });
    expect(resolveShortcut(key('G'))).toEqual({ type: 'genres' });
    expect(resolveShortcut(key('h'))).toEqual({ type: 'hints' });
    expect(resolveShortcut(key('h', { repeat: true }))).toBeNull();
    expect(resolveShortcut(key('Escape'))).toEqual({ type: 'closeSheet' });
    expect(resolveShortcut(key('z'))).toBeNull();
  });

  it('ignores handled events and chords', () => {
    expect(resolveShortcut(key(' ', { defaultPrevented: true }))).toBeNull();
    expect(resolveShortcut(key('s', { ctrlKey: true }))).toBeNull();
    expect(resolveShortcut(key('s', { metaKey: true }))).toBeNull();
    expect(resolveShortcut(key('s', { altKey: true }))).toBeNull();
    // ←/→ still pick the deck while Alt / Option is held (a snap on each deck in turn).
    expect(resolveShortcut(key('ArrowLeft', { altKey: true }))).toEqual({ type: 'selectDeck', deck: 'A' });
    expect(resolveShortcut(key('ArrowRight', { altKey: true, shiftKey: true }))).toEqual({ type: 'selectDeck', deck: 'B' });
    expect(resolveShortcut(key('a', { code: 'KeyA', metaKey: true }))).toBeNull();
  });

  it('ignores repeats of one-shot and glide keys (a tap, not a hold, speeds a glide up) but not of nudge keys', () => {
    for (const k of [' ', 's', 'x', 'p', '-', '1', '2', 'c', 'd', 'k', 'ArrowUp', 'q', 'e']) {
      expect(resolveShortcut(key(k, { repeat: true }))).toBeNull();
    }
    expect(resolveShortcut(key('U', { repeat: true, shiftKey: true }))).toBeNull();
    expect(resolveShortcut(key('.', { repeat: true }))).not.toBeNull();
  });

  it('ignores text fields, the open sheet and the crate', () => {
    const input = document.createElement('input');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const sheet = document.createElement('div');
    sheet.className = 'dojo-shortcuts';
    const inner = document.createElement('button');
    sheet.append(inner);
    const crate = document.createElement('div');
    crate.className = 'dojo-crate';
    const tape = document.createElement('button');
    crate.append(tape);
    for (const target of [input, editable, inner, tape]) {
      expect(resolveShortcut(key('s', { target }))).toBeNull();
    }
  });

  it('leaves arrows to sliders, range inputs and the waveform, but not A/D', () => {
    const slider = document.createElement('div');
    slider.setAttribute('role', 'slider');
    const range = document.createElement('input');
    range.type = 'range';
    for (const target of [slider, range]) {
      for (const arrow of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']) {
        expect(resolveShortcut(key(arrow, { target }))).toBeNull();
      }
      expect(resolveShortcut(key('d', { target }))).toEqual({ type: 'glide', target: 'crossfader', direction: 1, fast: false });
      // A slider focused by a click doesn't keep the arrows.
      expect(resolveShortcut(key('ArrowRight', { target }), false)).toEqual({ type: 'selectDeck', deck: 'B' });
    }
  });
});

describe('SHORTCUTS', () => {
  it('lists every shortcut', () => {
    expect(SHORTCUTS.flatMap((r) => r.keys)).toEqual(
      expect.arrayContaining([
        '1', '2', '←', '→', 'Space', 'S', 'X', 'P', 'V', 'T', 'A', 'D', 'C', ',', '.',
        'U', 'I', 'J', 'K', 'N', 'M', '↑', '↓', 'Q', 'E', '⇧', 'Alt+A', 'Alt+D', '?', 'Esc',
      ]),
    );
  });
});

function fakeDeck(): ShortcutDeck & Record<string, ReturnType<typeof vi.fn>> {
  return {
    setActive: vi.fn(), cueDown: vi.fn(), cueUp: vi.fn(), jumpToCue: vi.fn(),
    togglePlay: vi.fn(), sync: vi.fn(), nudge: vi.fn(),
  };
}

describe('createShortcuts', () => {
  let now = 0;
  let queue: FrameRequestCallback[] = [];
  let uninstall: () => void;
  const A = fakeDeck();
  const B = fakeDeck();
  let value = 0;
  const crossfader = {
    min: -1, max: 1, stops: [-1, 1],
    getValue: () => value,
    // Snaps to the 0.01 grid like the real slider.
    setValue: vi.fn((v: number) => { value = Math.max(-1, Math.min(1, Math.round(v * 100) / 100)); }),
    setHeld: vi.fn(),
    centre: vi.fn(),
    snap: vi.fn((side: -1 | 1) => { value = side; }),
    jump: vi.fn((v: number) => { value = v; }),
  };
  const sheet = { toggle: vi.fn(), close: vi.fn(), isOpen: () => false };
  /** A knob or fader on the 0.01 grid, like the real ones. */
  const control = (min: number, max: number, stops: number[], start: number) => {
    const c = {
      min, max, stops, v: start,
      getValue: () => c.v,
      setValue: vi.fn((v: number) => { c.v = Math.max(min, Math.min(max, Math.round(v * 100) / 100)); }),
      setHeld: vi.fn(),
      jump: vi.fn((v: number) => { c.v = v; }),
    };
    return c;
  };
  const channel = () => ({
    eq: { high: control(-1, 1, [-1, 0, 1], 0), mid: control(-1, 1, [-1, 0, 1], 0), low: control(-1, 1, [-1, 0, 1], 0) },
    volume: control(0, 1, [0, 0.8, 1], 0.8),
    reset: vi.fn(), resetEqs: vi.fn(), flattenEqs: vi.fn(), togglePhones: vi.fn(),
  });
  let mixer = { channels: { A: channel(), B: channel() }, setActive: vi.fn() };
  const frame = (ms: number) => {
    now += ms;
    const run = queue;
    queue = [];
    run.forEach((cb) => cb(now));
  };
  const press = (k: string, type: 'keydown' | 'keyup' = 'keydown') =>
    document.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true }));

  beforeEach(() => {
    now = 0; value = 0; queue = [];
    vi.clearAllMocks();
    mixer = { channels: { A: channel(), B: channel() }, setActive: vi.fn() };
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => queue.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => { queue = []; });
    uninstall = createShortcuts({ decks: { A, B }, crossfader, mixer, sheet }).install();
  });
  afterEach(() => {
    uninstall();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('starts with Deck A active; 1 and 2 move it and only the active deck cues', () => {
    expect(A.setActive).toHaveBeenLastCalledWith(true);
    press('2');
    press('1');
    press('s');
    press('s', 'keyup');
    expect(A.cueDown).toHaveBeenCalledOnce();
    expect(A.cueUp).toHaveBeenCalledOnce();
    expect(B.cueDown).not.toHaveBeenCalled();
    expect(B.setActive).toHaveBeenLastCalledWith(false);
  });

  it('← and → select the deck, and the mixer strip follows', () => {
    press('ArrowRight');
    expect(B.setActive).toHaveBeenLastCalledWith(true);
    expect(mixer.setActive).toHaveBeenLastCalledWith('B');
    press('ArrowLeft');
    expect(A.setActive).toHaveBeenLastCalledWith(true);
    expect(mixer.setActive).toHaveBeenLastCalledWith('A');
    expect(crossfader.setHeld).not.toHaveBeenCalled();
  });

  it('after clicking a knob, ← / → still pick the deck the EQ keys turn; after Tab they go to the knob', () => {
    const knob = document.createElement('div');
    knob.setAttribute('role', 'slider');
    knob.tabIndex = 0;
    document.body.append(knob);
    const onKnob = (k: string) =>
      knob.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    const turned = vi.fn();
    knob.addEventListener('keydown', turned);
    knob.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    onKnob('ArrowRight');
    onKnob('i');
    expect(mixer.channels.B.eq.high.setHeld).toHaveBeenLastCalledWith(true);
    onKnob('ArrowLeft');
    onKnob('u');
    expect(mixer.channels.A.eq.high.setHeld).toHaveBeenLastCalledWith(true);
    // The knob itself never saw the arrows, only the letter keys.
    expect(turned.mock.calls.map(([e]) => (e as KeyboardEvent).key)).toEqual(['i', 'u']);
    press('Tab');
    mixer.setActive.mockClear();
    onKnob('ArrowRight');
    expect(mixer.setActive).not.toHaveBeenCalled();
    knob.remove();
  });

  it('the tempo slider never takes the arrows, even after Tab', () => {
    const tempo = document.createElement('div');
    tempo.className = 'dojo-deck-tempo';
    const range = document.createElement('input');
    range.type = 'range';
    tempo.append(range);
    document.body.append(tempo);
    const moved = vi.fn();
    range.addEventListener('keydown', moved);
    press('Tab');
    range.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(mixer.setActive).toHaveBeenLastCalledWith('B');
    expect(moved).not.toHaveBeenCalled();
    tempo.remove();
  });

  const keydown = (k: string, extra: KeyboardEventInit = {}) =>
    document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }));

  it('EQ and fader keys glide the selected deck\'s controls', () => {
    press('u'); press('k'); press('ArrowUp');
    run(1000);
    // One tap: a sixteenth of the knob's travel (2) a second, same as the crossfader.
    expect(mixer.channels.A.eq.high.v).toBeCloseTo(-0.125, 1);
    expect(mixer.channels.A.eq.mid.v).toBeCloseTo(0.125, 1);
    // The fader travels 0..1: a sixteenth of that a second.
    expect(mixer.channels.A.volume.v).toBeCloseTo(0.86, 1);
    expect(mixer.channels.B.eq.high.v).toBe(0);
    press('2');
    press('n');
    run(500);
    expect(mixer.channels.B.eq.low.v).toBeLessThan(0);
    expect(mixer.channels.A.eq.low.v).toBe(0);
  });

  it('a glide comes to rest at the next stop: Flat for a knob, 80% or full for a fader', () => {
    mixer.channels.A.eq.low.v = -0.5;
    press('m');
    run(10000);
    expect(mixer.channels.A.eq.low.v).toBe(0);
    expect(mixer.channels.A.eq.low.setHeld).toHaveBeenLastCalledWith(false);
    press('m');
    run(20000);
    expect(mixer.channels.A.eq.low.v).toBe(1);
    press('ArrowUp');
    run(20000);
    expect(mixer.channels.A.volume.v).toBe(1);
    expect(queue).toHaveLength(0);
  });

  it('Shift makes a tap count twice: double the speed', () => {
    keydown('U', { shiftKey: true });
    run(1000);
    expect(mixer.channels.A.eq.high.v).toBeCloseTo(-0.25, 1);
    keydown('A', { shiftKey: true });
    run(1000);
    expect(value).toBeCloseTo(-0.25, 1);
    // Shift the other way from double speed stops it.
    keydown('D', { shiftKey: true });
    expect(crossfader.setHeld).toHaveBeenLastCalledWith(false);
  });

  it('Alt+→ switches deck mid-chord, so Alt+M then snaps the other deck', () => {
    keydown('˜', { code: 'KeyN', altKey: true });
    expect(mixer.channels.A.eq.low.jump).toHaveBeenLastCalledWith(-1);
    // Handled (so not the browser's Back / Forward).
    expect(keydown('ArrowRight', { altKey: true })).toBe(false);
    keydown('µ', { code: 'KeyM', altKey: true });
    expect(mixer.channels.B.eq.low.jump).toHaveBeenCalled();
    expect(mixer.channels.A.eq.low.jump).toHaveBeenCalledTimes(1);
  });

  it('Alt jumps an EQ to its next stop: kill, Flat, full', () => {
    keydown('˜', { code: 'KeyN', altKey: true });
    expect(mixer.channels.A.eq.low.jump).toHaveBeenLastCalledWith(-1);
    keydown('µ', { code: 'KeyM', altKey: true });
    expect(mixer.channels.A.eq.low.jump).toHaveBeenLastCalledWith(0);
    keydown('µ', { code: 'KeyM', altKey: true });
    expect(mixer.channels.A.eq.low.jump).toHaveBeenLastCalledWith(1);
    keydown('ArrowDown', { altKey: true });
    expect(mixer.channels.A.volume.jump).toHaveBeenLastCalledWith(0);
    keydown('ArrowUp', { altKey: true });
    expect(mixer.channels.A.volume.jump).toHaveBeenLastCalledWith(0.8);
  });

  it('Q / E reset deck A / B\'s EQ to flat, whichever deck is selected, and leave the faders alone', () => {
    press('2');
    press('q');
    expect(mixer.channels.A.flattenEqs).toHaveBeenCalledOnce();
    expect(mixer.channels.B.flattenEqs).not.toHaveBeenCalled();
    press('e');
    expect(mixer.channels.B.flattenEqs).toHaveBeenCalledOnce();
    expect(mixer.channels.A.volume.v).toBe(0.8);
    expect(mixer.channels.B.volume.v).toBe(0.8);
  });

  it('Q stops an EQ glide on deck A before flattening it', () => {
    press('n');
    run(500);
    expect(mixer.channels.A.eq.low.v).toBeLessThan(0);
    press('q');
    const after = mixer.channels.A.eq.low.v;
    run(1000);
    expect(mixer.channels.A.eq.low.v).toBe(after);
    expect(mixer.channels.A.flattenEqs).toHaveBeenCalledOnce();
  });

  it('X jumps the active deck to its cue, Space toggles play, - syncs', () => {
    press('2');
    press('x'); press(' '); press('-');
    expect(B.jumpToCue).toHaveBeenCalledOnce();
    expect(B.togglePlay).toHaveBeenCalledOnce();
    expect(B.sync).toHaveBeenCalledOnce();
  });

  const run = (ms: number) => { for (let t = 0; t < ms; t += 50) frame(50); };

  it('one tap moves the crossfader at 60 fps, and a second tap only doubles the speed', () => {
    const run60 = (ms: number) => { for (let t = 0; t < ms; t += 16) frame(16); };
    press('d'); press('d', 'keyup');
    run60(1000);
    // Slowest speed: about 0.125 per second, even though each frame's move is under half a slider step.
    expect(value).toBeGreaterThan(0.1);
    expect(value).toBeLessThan(0.15);
    press('d'); press('d', 'keyup');
    const before = value;
    run60(1000);
    expect(value - before).toBeGreaterThan(0.22);
    expect(value - before).toBeLessThan(0.28);
  });

  it('a tap keeps fading on its own to the end, then clears the grabbed look', () => {
    press('a'); press('a', 'keyup');
    expect(crossfader.setHeld).toHaveBeenLastCalledWith(true);
    run(4000);
    expect(value).toBeCloseTo(-0.5, 1);
    run(13000);
    expect(value).toBe(-1);
    expect(crossfader.setHeld).toHaveBeenLastCalledWith(false);
    expect(queue).toHaveLength(0);
  });

  it('each extra tap the same way doubles the speed', () => {
    value = 1;
    press('a');
    run(1000);
    const one = 1 - value;
    press('a');
    const before = value;
    run(1000);
    expect(before - value).toBeCloseTo(2 * one, 1);
  });

  it('holding a key does not speed it up', () => {
    press('d');
    run(4000);
    expect(value).toBeCloseTo(0.5, 1);
  });

  it('the opposite key slows the fade, then stops it, then fades the other way', () => {
    press('a'); press('a');
    run(1000);
    press('d');
    let before = value;
    run(1000);
    expect(before - value).toBeCloseTo(0.125, 1);
    press('d');
    const stopped = value;
    expect(crossfader.setHeld).toHaveBeenLastCalledWith(false);
    run(1000);
    expect(value).toBe(stopped);
    press('d');
    before = value;
    run(1000);
    expect(value - before).toBeCloseTo(0.125, 1);
  });

  it('C stops the fade and centres', () => {
    press('d'); press('d', 'keyup');
    run(500);
    press('c');
    expect(crossfader.centre).toHaveBeenCalled();
    expect(crossfader.setHeld).toHaveBeenLastCalledWith(false);
    expect(queue).toHaveLength(0);
  });

  it('Alt+A / Alt+D stop the fade and snap to that end at once', () => {
    press('d'); press('d', 'keyup');
    run(500);
    keydown('å', { code: 'KeyA', altKey: true });
    expect(crossfader.jump).toHaveBeenLastCalledWith(-1);
    expect(value).toBe(-1);
    expect(queue).toHaveLength(0);
    keydown('∂', { code: 'KeyD', altKey: true });
    expect(crossfader.jump).toHaveBeenLastCalledWith(1);
  });

  it('stops and leaves the value alone when it was changed from outside', () => {
    press('d'); press('d', 'keyup');
    run(500);
    value = -0.5;
    run(500);
    expect(value).toBe(-0.5);
    expect(crossfader.setHeld).toHaveBeenLastCalledWith(false);
  });

  it('ignores auto-repeat keydowns and does nothing at the end it is already at', () => {
    press('d');
    const repeat = new KeyboardEvent('keydown', { key: 'a', repeat: true, bubbles: true, cancelable: true });
    document.dispatchEvent(repeat);
    run(500);
    expect(value).toBeGreaterThan(0);
    press('d', 'keyup');
    uninstall();
    uninstall = createShortcuts({ decks: { A, B }, crossfader, mixer, sheet }).install();
    value = -1;
    crossfader.setHeld.mockClear();
    press('a');
    expect(crossfader.setHeld).not.toHaveBeenCalled();
  });

  it('C centres, ? toggles the sheet, Esc closes it', () => {
    press('c'); press('?'); press('Escape');
    expect(crossfader.centre).toHaveBeenCalled();
    expect(sheet.toggle).toHaveBeenCalled();
    expect(sheet.close).toHaveBeenCalled();
  });

  it('holds nudge until the key is released', () => {
    press('.');
    expect(A.nudge).toHaveBeenLastCalledWith(1);
    press('.', 'keyup');
    expect(A.nudge).toHaveBeenLastCalledWith(0);
  });

  it('window blur releases cue and nudge but a running fade carries on', () => {
    press('s'); press(','); press('d');
    window.dispatchEvent(new Event('blur'));
    run(100);
    expect(value).toBeGreaterThan(0);
    expect(A.cueUp).toHaveBeenCalled();
    expect(A.nudge).toHaveBeenLastCalledWith(0);
    expect(crossfader.setHeld).toHaveBeenLastCalledWith(true);
    uninstall();
    expect(crossfader.setHeld).toHaveBeenLastCalledWith(false);
  });

  it('prevents default on handled keys', () => {
    const e = new KeyboardEvent('keydown', { key: ' ', cancelable: true, bubbles: true });
    document.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });
});
