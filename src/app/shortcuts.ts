import { crossfadeSpeed, crossfadeStep, tapLevel } from './crossfade';
import type { ShortcutRow, ShortcutSheet } from '../ui/shortcut-sheet/shortcut-sheet';
import type { ChannelHandle, CrossfaderHandle } from '../ui/mixer/mixer-panel';
import type { EqBand } from '../audio/mixer/mixer';
import { playBlip } from '../ui/ui-sounds';

export type DeckId = 'A' | 'B';

export type ShortcutAction =
  | { type: 'selectDeck'; deck: DeckId }
  | { type: 'cue' }
  | { type: 'jumpToCue' }
  | { type: 'togglePlay' }
  | { type: 'sync' }
  | { type: 'crossfade'; direction: -1 | 1 }
  | { type: 'snap'; direction: -1 | 1 }
  | { type: 'centre' }
  | { type: 'nudge'; direction: -1 | 1 }
  /** EQ band of the selected deck; Shift turns down into kill and up into Flat. */
  | { type: 'eq'; band: EqBand; direction: -1 | 1; shift: boolean }
  | { type: 'volume'; direction: -1 | 1 }
  | { type: 'genres' }
  | { type: 'hints' }
  | { type: 'sheet' }
  | { type: 'closeSheet' };

/** The parts of a KeyboardEvent the shortcuts look at. */
export interface KeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  defaultPrevented?: boolean;
  target?: EventTarget | null;
}

export const SHORTCUTS: ShortcutRow[] = [
  { keys: ['1', '2'], action: 'Select Deck A / B' },
  { keys: ['←', '→'], action: 'Select Deck A / B (EQ, fader, play, cue, sync and nudge keys follow)' },
  { keys: ['Space', 'P'], action: 'Play / pause' },
  { keys: ['S'], action: 'Set cue: mark this spot (never plays or pauses)' },
  { keys: ['X'], action: 'Jump to cue (or 0:00), still playing or paused' },
  { keys: ['-'], action: 'Sync tempo to the other deck' },
  { keys: ['T', 'Y'], action: 'Hold: Deck A / B effect under the mouse (move to play it). Tap: Bypass on / off' },
  { keys: ['A'], action: 'Fade toward Deck A (tap again: faster; D slows, then reverses)' },
  { keys: ['D'], action: 'Fade toward Deck B (tap again: faster; A slows, then reverses)' },
  { keys: ['⇧A', '⇧D'], action: 'Snap the crossfader all the way to Deck A / B (or click its A / D end)' },
  { keys: ['C'], action: 'Centre the crossfader' },
  { keys: [',', '.'], action: 'Hold to nudge slower / faster' },
  { keys: ['U', 'I'], action: 'High down / up on the selected deck' },
  { keys: ['J', 'K'], action: 'Mid down / up' },
  { keys: ['N', 'M'], action: 'Low down / up' },
  { keys: ['⇧U', '⇧J', '⇧N'], action: 'Kill High / Mid / Low (Shift)' },
  { keys: ['⇧I', '⇧K', '⇧M'], action: 'Put High / Mid / Low back to the middle' },
  { keys: ['↑', '↓'], action: 'Fader up / down on the selected deck' },
  { keys: ['G'], action: 'Browse by genre for the selected deck' },
  { keys: ['H'], action: 'Show / hide the key hints on the controls' },
  { keys: ['?'], action: 'Show / hide this sheet' },
  { keys: ['Esc'], action: 'Close this sheet' },
];

const NO_REPEAT = new Set([' ', 's', 'x', 'p', '-', '1', '2', 'c', 'g', 'h', '?']);
const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const EQ_KEYS: Record<string, { band: EqBand; direction: -1 | 1 }> = {
  u: { band: 'high', direction: -1 }, i: { band: 'high', direction: 1 },
  j: { band: 'mid', direction: -1 }, k: { band: 'mid', direction: 1 },
  n: { band: 'low', direction: -1 }, m: { band: 'low', direction: 1 },
};

/** Key → action, ignoring where the event came from. */
function actionForKey(key: string, shift = false): ShortcutAction | null {
  const lower = key.length === 1 ? key.toLowerCase() : key;
  const eq = EQ_KEYS[lower];
  if (eq) return { type: 'eq', ...eq, shift };
  switch (lower) {
    case '1': case 'ArrowLeft': return { type: 'selectDeck', deck: 'A' };
    case '2': case 'ArrowRight': return { type: 'selectDeck', deck: 'B' };
    case 'ArrowUp': return { type: 'volume', direction: 1 };
    case 'ArrowDown': return { type: 'volume', direction: -1 };
    case ' ': case 'p': return { type: 'togglePlay' };
    case 's': return { type: 'cue' };
    case 'x': return { type: 'jumpToCue' };
    case '-': return { type: 'sync' };
    case 'a': return shift ? { type: 'snap', direction: -1 } : { type: 'crossfade', direction: -1 };
    case 'd': return shift ? { type: 'snap', direction: 1 } : { type: 'crossfade', direction: 1 };
    case 'c': return { type: 'centre' };
    case ',': return { type: 'nudge', direction: -1 };
    case '.': return { type: 'nudge', direction: 1 };
    case 'g': return { type: 'genres' };
    case 'h': return { type: 'hints' };
    case '?': return { type: 'sheet' };
    case 'Escape': return { type: 'closeSheet' };
    default: return null;
  }
}

/**
 * The action a key press means, or null when it should be left alone.
 * `arrowsToSliders` (default true) leaves arrows to a focused slider; pass false when that slider
 * was focused by a mouse click rather than Tab, so ←/→ still pick the deck and ↑/↓ its volume.
 */
export function resolveShortcut(e: KeyEventLike, arrowsToSliders = true): ShortcutAction | null {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return null;
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest('input:not([type=range]), textarea, select, [contenteditable]:not([contenteditable=false])')) {
    return null;
  }
  // The shortcut sheet, the crate, the genre browser and the tutorial's card handle their own keys.
  if (target?.closest('.dojo-shortcuts, .dojo-crate, .dojo-genres, .dojo-tutorial-modal')) return null;
  // The tempo slider never takes the arrows: they pick the deck and its volume instead.
  if (
    arrowsToSliders && ARROWS.has(e.key) &&
    target?.closest('[role=slider], input[type=range]') && !target.closest('.dojo-deck-tempo')
  ) {
    return null;
  }
  const lower = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.repeat && NO_REPEAT.has(lower)) return null;
  // Kill and Flat are one-shots; a held band key keeps turning.
  if (e.repeat && e.shiftKey && EQ_KEYS[lower]) return null;
  return actionForKey(e.key, e.shiftKey === true);
}

export interface ShortcutDeck {
  setActive(active: boolean): void;
  cueDown(): void;
  cueUp(): void;
  jumpToCue(): void;
  togglePlay(): void;
  sync(): void;
  nudge(direction: -1 | 0 | 1): void;
}

export interface ShortcutsOptions {
  decks: Record<DeckId, ShortcutDeck>;
  crossfader: CrossfaderHandle;
  /** The mixer strips the EQ and volume keys act on, with the selected-strip mark. */
  mixer?: { channels: Record<DeckId, ChannelHandle>; setActive(id: DeckId): void };
  sheet: Pick<ShortcutSheet, 'toggle' | 'close' | 'isOpen'>;
  /** Opens the genre browser for the selected deck. */
  onGenres?: (deck: DeckId) => void;
  /** Shows or hides the key hints on the controls. */
  onHints?: () => void;
}

export function createShortcuts({ decks, crossfader, mixer, sheet, onGenres, onHints }: ShortcutsOptions) {
  let active: DeckId = 'A';
  let cueHeld: ShortcutDeck | null = null;
  let nudgeHeld: { deck: ShortcutDeck; key: string } | null = null;
  /**
   * The running crossfade: `level` taps strong, signed by direction (-1 toward A, 1 toward B).
   * `position` is the exact, unrounded fade position; the crossfader snaps to its 0.01 grid, so
   * stepping from its rounded value would lose every frame's move smaller than half a step (a slow
   * fade would never start). `lastSet` is what the crossfader read back, to spot a hand on it.
   */
  let fade: { level: number; position: number; lastSet: number } | null = null;
  let lastFrame = 0;
  let raf = 0;

  function setActive(id: DeckId) {
    active = id;
    decks.A.setActive(id === 'A');
    decks.B.setActive(id === 'B');
    mixer?.setActive(id);
  }

  function stopFade(sound = false) {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (!fade) return;
    fade = null;
    crossfader.setHeld(false);
    if (sound) playBlip('release');
  }

  function frame(now: number) {
    if (!fade) {
      raf = 0;
      return;
    }
    // Someone dragged, wheeled or reset the crossfader: leave their value alone.
    if (crossfader.getValue() !== fade.lastSet) {
      stopFade();
      return;
    }
    const direction = Math.sign(fade.level);
    fade.position = crossfadeStep(fade.position, direction, crossfadeSpeed(fade.level), now - lastFrame);
    crossfader.setValue(fade.position);
    fade.lastSet = crossfader.getValue();
    lastFrame = now;
    if (fade.position === direction) {
      stopFade();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  /** Each tap toward a side speeds the fade up; a tap the other way slows it, stops it, then reverses it. */
  function crossfadeTap(direction: -1 | 1) {
    if (!fade) {
      if (crossfader.getValue() === direction) return;
      const start = crossfader.getValue();
      fade = { level: direction, position: start, lastSet: start };
      lastFrame = performance.now();
      crossfader.setHeld(true);
      playBlip('press');
      raf = requestAnimationFrame(frame);
      return;
    }
    fade.level = tapLevel(fade.level, direction);
    if (fade.level === 0) stopFade(true);
    else playBlip('press');
  }

  function releaseAll() {
    cueHeld?.cueUp();
    cueHeld = null;
    nudgeHeld?.deck.nudge(0);
    nudgeHeld = null;
  }

  /** True when focus last moved by pointer: a clicked slider then doesn't keep the arrow keys. */
  let pointerFocus = true;
  const onPointerDown = () => { pointerFocus = true; };

  /** Arrows, before the focused control sees them; every other key after (it may claim it). */
  const onArrowKeyDown = (e: KeyboardEvent) => { if (ARROWS.has(e.key)) onKeyDown(e); };
  const onOtherKeyDown = (e: KeyboardEvent) => { if (!ARROWS.has(e.key)) onKeyDown(e); };

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Tab') pointerFocus = false;
    const action = resolveShortcut(e, !pointerFocus);
    if (!action) return;
    e.preventDefault();
    // Arrows are taken in the capture phase: one the shortcuts use must not also turn the
    // focused knob, seek the waveform or move the tempo slider.
    if (ARROWS.has(e.key)) e.stopPropagation();
    const deck = decks[active];
    switch (action.type) {
      case 'selectDeck': setActive(action.deck); break;
      case 'cue':
        if (!cueHeld) {
          cueHeld = deck;
          deck.cueDown();
        }
        break;
      case 'jumpToCue': deck.jumpToCue(); break;
      case 'togglePlay': deck.togglePlay(); break;
      case 'sync': deck.sync(); break;
      case 'crossfade':
        if (!e.repeat) crossfadeTap(action.direction);
        break;
      case 'snap':
        if (!e.repeat) {
          stopFade();
          crossfader.snap(action.direction);
        }
        break;
      case 'centre':
        stopFade();
        crossfader.centre();
        break;
      case 'nudge':
        if (nudgeHeld?.key !== e.key) {
          nudgeHeld?.deck.nudge(0);
          nudgeHeld = { deck, key: e.key };
          deck.nudge(action.direction);
        }
        break;
      case 'eq': {
        const channel = mixer?.channels[active];
        if (!channel) break;
        if (!action.shift) channel.nudgeEq(action.band, action.direction);
        else if (action.direction < 0) channel.killEq(action.band);
        else channel.resetEq(action.band);
        break;
      }
      case 'volume': mixer?.channels[active].nudgeVolume(action.direction); break;
      case 'genres': onGenres?.(active); break;
      case 'hints': onHints?.(); break;
      case 'sheet': sheet.toggle(); break;
      case 'closeSheet': sheet.close(); break;
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    const action = actionForKey(e.key);
    if (!action) return;
    if (action.type === 'cue' && cueHeld) {
      cueHeld.cueUp();
      cueHeld = null;
      e.preventDefault();
    } else if (action.type === 'nudge' && nudgeHeld?.key === e.key) {
      nudgeHeld.deck.nudge(0);
      nudgeHeld = null;
    }
  }

  function install(doc: Document = document, win: Window = window) {
    doc.addEventListener('keydown', onArrowKeyDown, true);
    doc.addEventListener('keydown', onOtherKeyDown);
    doc.addEventListener('keyup', onKeyUp);
    doc.addEventListener('pointerdown', onPointerDown, true);
    win.addEventListener('blur', releaseAll);
    return () => {
      doc.removeEventListener('keydown', onArrowKeyDown, true);
      doc.removeEventListener('keydown', onOtherKeyDown);
      doc.removeEventListener('keyup', onKeyUp);
      doc.removeEventListener('pointerdown', onPointerDown, true);
      win.removeEventListener('blur', releaseAll);
      releaseAll();
      stopFade();
    };
  }

  setActive('A');

  return { install, activate: setActive, getActive: () => active, releaseAll };
}
