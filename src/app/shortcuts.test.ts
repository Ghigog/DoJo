import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createShortcuts, resolveShortcut, SHORTCUTS, type ShortcutDeck } from './shortcuts';

const key = (k: string, extra: Record<string, unknown> = {}) => ({ key: k, ...extra });

describe('resolveShortcut', () => {
  it('maps keys to actions', () => {
    expect(resolveShortcut(key('1'))).toEqual({ type: 'selectDeck', deck: 'A' });
    expect(resolveShortcut(key('2'))).toEqual({ type: 'selectDeck', deck: 'B' });
    expect(resolveShortcut(key(' '))).toEqual({ type: 'cue' });
    expect(resolveShortcut(key('S'))).toEqual({ type: 'playFromCue' });
    expect(resolveShortcut(key('p'))).toEqual({ type: 'togglePlay' });
    expect(resolveShortcut(key('t'))).toEqual({ type: 'sync' });
    expect(resolveShortcut(key('a'))).toEqual({ type: 'crossfade', direction: -1 });
    expect(resolveShortcut(key('ArrowLeft'))).toEqual({ type: 'crossfade', direction: -1 });
    expect(resolveShortcut(key('d'))).toEqual({ type: 'crossfade', direction: 1 });
    expect(resolveShortcut(key('ArrowRight'))).toEqual({ type: 'crossfade', direction: 1 });
    expect(resolveShortcut(key('c'))).toEqual({ type: 'centre' });
    expect(resolveShortcut(key(','))).toEqual({ type: 'nudge', direction: -1 });
    expect(resolveShortcut(key('.'))).toEqual({ type: 'nudge', direction: 1 });
    expect(resolveShortcut(key('?'))).toEqual({ type: 'sheet' });
    expect(resolveShortcut(key('Escape'))).toEqual({ type: 'closeSheet' });
    expect(resolveShortcut(key('x'))).toBeNull();
  });

  it('ignores handled events and chords', () => {
    expect(resolveShortcut(key(' ', { defaultPrevented: true }))).toBeNull();
    expect(resolveShortcut(key('s', { ctrlKey: true }))).toBeNull();
    expect(resolveShortcut(key('s', { metaKey: true }))).toBeNull();
    expect(resolveShortcut(key('s', { altKey: true }))).toBeNull();
  });

  it('ignores repeats of one-shot keys but not of sweep or nudge keys', () => {
    for (const k of [' ', 's', 'p', 't', '1', '2', 'c']) {
      expect(resolveShortcut(key(k, { repeat: true }))).toBeNull();
    }
    expect(resolveShortcut(key('d', { repeat: true }))).not.toBeNull();
  });

  it('ignores text fields and the open sheet', () => {
    const input = document.createElement('input');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const sheet = document.createElement('div');
    sheet.className = 'dojo-shortcuts';
    const inner = document.createElement('button');
    sheet.append(inner);
    for (const target of [input, editable, inner]) {
      expect(resolveShortcut(key('s', { target }))).toBeNull();
    }
  });

  it('leaves arrows to sliders, range inputs and the waveform, but not A/D', () => {
    const slider = document.createElement('div');
    slider.setAttribute('role', 'slider');
    const range = document.createElement('input');
    range.type = 'range';
    for (const target of [slider, range]) {
      expect(resolveShortcut(key('ArrowRight', { target }))).toBeNull();
      expect(resolveShortcut(key('d', { target }))).toEqual({ type: 'crossfade', direction: 1 });
    }
  });
});

describe('SHORTCUTS', () => {
  it('lists every shortcut', () => {
    expect(SHORTCUTS.flatMap((r) => r.keys)).toEqual(
      expect.arrayContaining(['1', '2', 'Space', 'S', 'P', 'T', 'A', 'D', 'C', ',', '.', '?', 'Esc']),
    );
  });
});

function fakeDeck(): ShortcutDeck & Record<string, ReturnType<typeof vi.fn>> {
  return {
    setActive: vi.fn(), cueDown: vi.fn(), cueUp: vi.fn(), playFromCue: vi.fn(),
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
    setValue: vi.fn((v: number) => { value = v; }),
    setHeld: vi.fn(),
    centre: vi.fn(),
  };
  const sheet = { toggle: vi.fn(), close: vi.fn(), isOpen: () => false };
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
    uninstall = createShortcuts({ decks: { A, B }, crossfader, sheet }).install();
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
    press(' ');
    press(' ', 'keyup');
    expect(A.cueDown).toHaveBeenCalledOnce();
    expect(A.cueUp).toHaveBeenCalledOnce();
    expect(B.cueDown).not.toHaveBeenCalled();
    expect(B.setActive).toHaveBeenLastCalledWith(false);
  });

  it('S plays the active deck from cue, P toggles, T syncs', () => {
    press('2');
    press('s'); press('p'); press('t');
    expect(B.playFromCue).toHaveBeenCalledOnce();
    expect(B.togglePlay).toHaveBeenCalledOnce();
    expect(B.sync).toHaveBeenCalledOnce();
  });

  it('sweeps the crossfader, faster the longer D is held, and stops on release', () => {
    press('d');
    expect(crossfader.setHeld).toHaveBeenCalledWith(true);
    for (let i = 0; i < 30; i++) frame(1000 / 60);
    const first = value;
    for (let i = 0; i < 30; i++) frame(1000 / 60);
    const second = value - first;
    expect(first).toBeGreaterThan(0);
    expect(second).toBeGreaterThan(first);
    press('d', 'keyup');
    expect(crossfader.setHeld).toHaveBeenLastCalledWith(false);
    const stopped = value;
    frame(500);
    expect(value).toBe(stopped);
  });

  it('A and ArrowLeft sweep toward Deck A', () => {
    press('ArrowLeft');
    frame(100); frame(100);
    expect(value).toBeLessThan(0);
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

  it('releases cue, nudge and sweep on window blur', () => {
    press(' '); press(','); press('d');
    window.dispatchEvent(new Event('blur'));
    expect(A.cueUp).toHaveBeenCalled();
    expect(A.nudge).toHaveBeenLastCalledWith(0);
    expect(crossfader.setHeld).toHaveBeenLastCalledWith(false);
  });

  it('prevents default on handled keys', () => {
    const e = new KeyboardEvent('keydown', { key: ' ', cancelable: true, bubbles: true });
    document.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });
});
