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
    expect(resolveShortcut(key('p'))).toEqual({ type: 'togglePlay' });
    expect(resolveShortcut(key('t'))).toEqual({ type: 'sync' });
    expect(resolveShortcut(key('a'))).toEqual({ type: 'crossfade', direction: -1 });
    expect(resolveShortcut(key('ArrowLeft'))).toEqual({ type: 'selectDeck', deck: 'A' });
    expect(resolveShortcut(key('d'))).toEqual({ type: 'crossfade', direction: 1 });
    expect(resolveShortcut(key('A', { shiftKey: true }))).toEqual({ type: 'snap', direction: -1 });
    expect(resolveShortcut(key('D', { shiftKey: true }))).toEqual({ type: 'snap', direction: 1 });
    expect(resolveShortcut(key('ArrowRight'))).toEqual({ type: 'selectDeck', deck: 'B' });
    expect(resolveShortcut(key('ArrowUp'))).toEqual({ type: 'volume', direction: 1 });
    expect(resolveShortcut(key('ArrowDown'))).toEqual({ type: 'volume', direction: -1 });
    expect(resolveShortcut(key('u'))).toEqual({ type: 'eq', band: 'high', direction: -1, shift: false });
    expect(resolveShortcut(key('I'))).toEqual({ type: 'eq', band: 'high', direction: 1, shift: false });
    expect(resolveShortcut(key('j'))).toEqual({ type: 'eq', band: 'mid', direction: -1, shift: false });
    expect(resolveShortcut(key('k'))).toEqual({ type: 'eq', band: 'mid', direction: 1, shift: false });
    expect(resolveShortcut(key('n'))).toEqual({ type: 'eq', band: 'low', direction: -1, shift: false });
    expect(resolveShortcut(key('m'))).toEqual({ type: 'eq', band: 'low', direction: 1, shift: false });
    expect(resolveShortcut(key('N', { shiftKey: true }))).toEqual({ type: 'eq', band: 'low', direction: -1, shift: true });
    expect(resolveShortcut(key('c'))).toEqual({ type: 'centre' });
    expect(resolveShortcut(key(','))).toEqual({ type: 'nudge', direction: -1 });
    expect(resolveShortcut(key('.'))).toEqual({ type: 'nudge', direction: 1 });
    expect(resolveShortcut(key('?'))).toEqual({ type: 'sheet' });
    expect(resolveShortcut(key('g'))).toEqual({ type: 'genres' });
    expect(resolveShortcut(key('G'))).toEqual({ type: 'genres' });
    expect(resolveShortcut(key('h'))).toEqual({ type: 'hints' });
    expect(resolveShortcut(key('h', { repeat: true }))).toBeNull();
    expect(resolveShortcut(key('Escape'))).toEqual({ type: 'closeSheet' });
    expect(resolveShortcut(key('q'))).toBeNull();
  });

  it('ignores handled events and chords', () => {
    expect(resolveShortcut(key(' ', { defaultPrevented: true }))).toBeNull();
    expect(resolveShortcut(key('s', { ctrlKey: true }))).toBeNull();
    expect(resolveShortcut(key('s', { metaKey: true }))).toBeNull();
    expect(resolveShortcut(key('s', { altKey: true }))).toBeNull();
  });

  it('ignores repeats of one-shot keys but not of sweep or nudge keys', () => {
    for (const k of [' ', 's', 'x', 'p', 't', '1', '2', 'c']) {
      expect(resolveShortcut(key(k, { repeat: true }))).toBeNull();
    }
    expect(resolveShortcut(key('d', { repeat: true }))).not.toBeNull();
    expect(resolveShortcut(key('k', { repeat: true }))).not.toBeNull();
    expect(resolveShortcut(key('ArrowUp', { repeat: true }))).not.toBeNull();
    expect(resolveShortcut(key('U', { repeat: true, shiftKey: true }))).toBeNull();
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
      expect(resolveShortcut(key('d', { target }))).toEqual({ type: 'crossfade', direction: 1 });
      // A slider focused by a click doesn't keep the arrows.
      expect(resolveShortcut(key('ArrowRight', { target }), false)).toEqual({ type: 'selectDeck', deck: 'B' });
    }
  });
});

describe('SHORTCUTS', () => {
  it('lists every shortcut', () => {
    expect(SHORTCUTS.flatMap((r) => r.keys)).toEqual(
      expect.arrayContaining([
        '1', '2', '←', '→', 'Space', 'S', 'X', 'P', 'T', 'A', 'D', 'C', ',', '.',
        'U', 'I', 'J', 'K', 'N', 'M', '↑', '↓', '?', 'Esc',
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
    getValue: () => value,
    // Snaps to the 0.01 grid like the real slider.
    setValue: vi.fn((v: number) => { value = Math.max(-1, Math.min(1, Math.round(v * 100) / 100)); }),
    setHeld: vi.fn(),
    centre: vi.fn(),
    snap: vi.fn((side: -1 | 1) => { value = side; }),
  };
  const sheet = { toggle: vi.fn(), close: vi.fn(), isOpen: () => false };
  const channel = () => ({ nudgeEq: vi.fn(), killEq: vi.fn(), resetEq: vi.fn(), nudgeVolume: vi.fn(), reset: vi.fn(), resetEqs: vi.fn() });
  const mixer = { channels: { A: channel(), B: channel() }, setActive: vi.fn() };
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
    expect(mixer.channels.B.nudgeEq).toHaveBeenCalledWith('high', 1);
    onKnob('ArrowLeft');
    onKnob('u');
    expect(mixer.channels.A.nudgeEq).toHaveBeenCalledWith('high', -1);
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

  it('EQ and volume keys act on the selected deck; Shift kills or resets', () => {
    const shift = (k: string) =>
      document.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: true, bubbles: true, cancelable: true }));
    press('u'); press('k'); press('ArrowUp');
    expect(mixer.channels.A.nudgeEq).toHaveBeenCalledWith('high', -1);
    expect(mixer.channels.A.nudgeEq).toHaveBeenCalledWith('mid', 1);
    expect(mixer.channels.A.nudgeVolume).toHaveBeenCalledWith(1);
    press('2');
    shift('N'); shift('M'); press('ArrowDown');
    expect(mixer.channels.B.killEq).toHaveBeenCalledWith('low');
    expect(mixer.channels.B.resetEq).toHaveBeenCalledWith('low');
    expect(mixer.channels.B.nudgeVolume).toHaveBeenCalledWith(-1);
    expect(mixer.channels.B.nudgeEq).not.toHaveBeenCalled();
  });

  it('X jumps the active deck to its cue, Space and P toggle play, T syncs', () => {
    press('2');
    press('x'); press(' '); press('p'); press('t');
    expect(B.jumpToCue).toHaveBeenCalledOnce();
    expect(B.togglePlay).toHaveBeenCalledTimes(2);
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

  it('Shift+A / Shift+D stop the fade and snap to that end at once', () => {
    press('d'); press('d', 'keyup');
    run(500);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'A', shiftKey: true, bubbles: true, cancelable: true }));
    expect(crossfader.snap).toHaveBeenLastCalledWith(-1);
    expect(value).toBe(-1);
    expect(queue).toHaveLength(0);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'D', shiftKey: true, bubbles: true, cancelable: true }));
    expect(crossfader.snap).toHaveBeenLastCalledWith(1);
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
