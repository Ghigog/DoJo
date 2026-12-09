import { crossfadeSpeed, crossfadeStep, tapLevel } from './crossfade';
import type { ShortcutRow, ShortcutSheet } from '../ui/shortcut-sheet/shortcut-sheet';
import type { CrossfaderHandle } from '../ui/mixer/mixer-panel';
import { playBlip } from '../ui/ui-sounds';

export type DeckId = 'A' | 'B';

export type ShortcutAction =
  | { type: 'selectDeck'; deck: DeckId }
  | { type: 'cue' }
  | { type: 'jumpToCue' }
  | { type: 'togglePlay' }
  | { type: 'sync' }
  | { type: 'crossfade'; direction: -1 | 1 }
  | { type: 'centre' }
  | { type: 'nudge'; direction: -1 | 1 }
  | { type: 'genres' }
  | { type: 'sheet' }
  | { type: 'closeSheet' };

/** The parts of a KeyboardEvent the shortcuts look at. */
export interface KeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  defaultPrevented?: boolean;
  target?: EventTarget | null;
}

export const SHORTCUTS: ShortcutRow[] = [
  { keys: ['1', '2'], action: 'Select Deck A / B' },
  { keys: ['Space', 'P'], action: 'Play / pause' },
  { keys: ['S'], action: 'Set cue: mark this spot (never plays or pauses)' },
  { keys: ['X'], action: 'Jump to cue (or 0:00), still playing or paused' },
  { keys: ['T'], action: 'Sync tempo to the other deck' },
  { keys: ['A', '←'], action: 'Fade toward Deck A (tap again: faster; D slows, then reverses)' },
  { keys: ['D', '→'], action: 'Fade toward Deck B (tap again: faster; A slows, then reverses)' },
  { keys: ['A', 'D'], action: 'The opposite key stops a fade' },
  { keys: ['C'], action: 'Centre the crossfader' },
  { keys: [',', '.'], action: 'Hold to nudge slower / faster' },
  { keys: ['G'], action: 'Browse by genre for the selected deck' },
  { keys: ['?'], action: 'Show / hide this sheet' },
  { keys: ['Esc'], action: 'Close this sheet' },
];

const NO_REPEAT = new Set([' ', 's', 'x', 'p', 't', '1', '2', 'c', 'g', '?']);
const ARROWS = new Set(['ArrowLeft', 'ArrowRight']);

/** Key → action, ignoring where the event came from. */
function actionForKey(key: string): ShortcutAction | null {
  switch (key.length === 1 ? key.toLowerCase() : key) {
    case '1': return { type: 'selectDeck', deck: 'A' };
    case '2': return { type: 'selectDeck', deck: 'B' };
    case ' ': case 'p': return { type: 'togglePlay' };
    case 's': return { type: 'cue' };
    case 'x': return { type: 'jumpToCue' };
    case 't': return { type: 'sync' };
    case 'a': case 'ArrowLeft': return { type: 'crossfade', direction: -1 };
    case 'd': case 'ArrowRight': return { type: 'crossfade', direction: 1 };
    case 'c': return { type: 'centre' };
    case ',': return { type: 'nudge', direction: -1 };
    case '.': return { type: 'nudge', direction: 1 };
    case 'g': return { type: 'genres' };
    case '?': return { type: 'sheet' };
    case 'Escape': return { type: 'closeSheet' };
    default: return null;
  }
}

/** The action a key press means, or null when it should be left alone. */
export function resolveShortcut(e: KeyEventLike): ShortcutAction | null {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return null;
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest('input:not([type=range]), textarea, select, [contenteditable]:not([contenteditable=false])')) {
    return null;
  }
  // The shortcut sheet, the crate and the genre browser handle their own keys.
  if (target?.closest('.dojo-shortcuts, .dojo-crate, .dojo-genres')) return null;
  if (ARROWS.has(e.key) && target?.closest('[role=slider], input[type=range]')) return null;
  const lower = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.repeat && NO_REPEAT.has(lower)) return null;
  return actionForKey(e.key);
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
  sheet: Pick<ShortcutSheet, 'toggle' | 'close' | 'isOpen'>;
  /** Opens the genre browser for the selected deck. */
  onGenres?: (deck: DeckId) => void;
}

export function createShortcuts({ decks, crossfader, sheet, onGenres }: ShortcutsOptions) {
  let active: DeckId = 'A';
  let cueHeld: ShortcutDeck | null = null;
  let nudgeHeld: { deck: ShortcutDeck; key: string } | null = null;
  /** The running crossfade: `level` taps strong, signed by direction (-1 toward A, 1 toward B). */
  let fade: { level: number; lastSet: number } | null = null;
  let lastFrame = 0;
  let raf = 0;

  function setActive(id: DeckId) {
    active = id;
    decks.A.setActive(id === 'A');
    decks.B.setActive(id === 'B');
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
    crossfader.setValue(crossfadeStep(fade.lastSet, direction, crossfadeSpeed(fade.level), now - lastFrame));
    fade.lastSet = crossfader.getValue();
    lastFrame = now;
    if (fade.lastSet === direction) {
      stopFade();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  /** Each tap toward a side speeds the fade up; a tap the other way slows it, stops it, then reverses it. */
  function crossfadeTap(direction: -1 | 1) {
    if (!fade) {
      if (crossfader.getValue() === direction) return;
      fade = { level: direction, lastSet: crossfader.getValue() };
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

  function onKeyDown(e: KeyboardEvent) {
    const action = resolveShortcut(e);
    if (!action) return;
    e.preventDefault();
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
      case 'genres': onGenres?.(active); break;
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
    doc.addEventListener('keydown', onKeyDown);
    doc.addEventListener('keyup', onKeyUp);
    win.addEventListener('blur', releaseAll);
    return () => {
      doc.removeEventListener('keydown', onKeyDown);
      doc.removeEventListener('keyup', onKeyUp);
      win.removeEventListener('blur', releaseAll);
      releaseAll();
      stopFade();
    };
  }

  setActive('A');

  return { install, activate: setActive, getActive: () => active, releaseAll };
}
