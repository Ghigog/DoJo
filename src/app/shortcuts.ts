import { crossfadeSpeed, crossfadeStep } from './crossfade';
import type { ShortcutRow, ShortcutSheet } from '../ui/shortcut-sheet/shortcut-sheet';
import type { CrossfaderHandle } from '../ui/mixer/mixer-panel';
import { playBlip } from '../ui/ui-sounds';

export type DeckId = 'A' | 'B';

export type ShortcutAction =
  | { type: 'selectDeck'; deck: DeckId }
  | { type: 'cue' }
  | { type: 'playFromCue' }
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
  { keys: ['Space'], action: 'Cue: paused, set the cue point here (hold to listen); playing, jump back to it and stop' },
  { keys: ['S'], action: 'Play from cue (or from 0:00)' },
  { keys: ['P'], action: 'Play / pause' },
  { keys: ['T'], action: 'Sync tempo to the other deck' },
  { keys: ['A', '←'], action: 'Tap to fade to Deck A (hold to speed up)' },
  { keys: ['D', '→'], action: 'Tap to fade to Deck B (hold to speed up)' },
  { keys: ['A', 'D'], action: 'The opposite key stops a fade' },
  { keys: ['C'], action: 'Centre the crossfader' },
  { keys: [',', '.'], action: 'Hold to nudge slower / faster' },
  { keys: ['G'], action: 'Browse by genre for the selected deck' },
  { keys: ['?'], action: 'Show / hide this sheet' },
  { keys: ['Esc'], action: 'Close this sheet' },
];

const NO_REPEAT = new Set([' ', 's', 'p', 't', '1', '2', 'c', 'g', '?']);
const ARROWS = new Set(['ArrowLeft', 'ArrowRight']);

/** Key → action, ignoring where the event came from. */
function actionForKey(key: string): ShortcutAction | null {
  switch (key.length === 1 ? key.toLowerCase() : key) {
    case '1': return { type: 'selectDeck', deck: 'A' };
    case '2': return { type: 'selectDeck', deck: 'B' };
    case ' ': return { type: 'cue' };
    case 's': return { type: 'playFromCue' };
    case 'p': return { type: 'togglePlay' };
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
  playFromCue(): void;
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
  /** The running crossfade: it keeps going after the key is let go. */
  let fade: {
    direction: -1 | 1;
    speed: number;
    heldKey: string | null;
    holdStart: number;
    lastSet: number;
  } | null = null;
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
    if (fade.heldKey) fade.speed = Math.max(fade.speed, crossfadeSpeed(now - fade.holdStart));
    crossfader.setValue(crossfadeStep(fade.lastSet, fade.direction, fade.speed, now - lastFrame));
    fade.lastSet = crossfader.getValue();
    lastFrame = now;
    if (fade.lastSet === fade.direction) {
      stopFade();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function crossfadeKey(key: string, direction: -1 | 1) {
    const now = performance.now();
    if (!fade) {
      if (crossfader.getValue() === direction) return;
      fade = { direction, speed: crossfadeSpeed(0), heldKey: key, holdStart: now, lastSet: crossfader.getValue() };
      lastFrame = now;
      crossfader.setHeld(true);
      playBlip('press');
      raf = requestAnimationFrame(frame);
    } else if (fade.direction !== direction) {
      stopFade(true);
    } else {
      fade.heldKey = key;
      fade.holdStart = now;
    }
  }

  function endHold(key?: string) {
    if (fade && (key === undefined || fade.heldKey === key)) fade.heldKey = null;
  }

  function releaseAll() {
    cueHeld?.cueUp();
    cueHeld = null;
    nudgeHeld?.deck.nudge(0);
    nudgeHeld = null;
    endHold();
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
      case 'playFromCue': deck.playFromCue(); break;
      case 'togglePlay': deck.togglePlay(); break;
      case 'sync': deck.sync(); break;
      case 'crossfade':
        if (!e.repeat) crossfadeKey(e.key.toLowerCase(), action.direction);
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
    } else if (action.type === 'crossfade') {
      endHold(e.key.toLowerCase());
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
