import { createGlides, type KeyControl } from './glide';
import type { ShortcutRow, ShortcutSheet } from '../ui/shortcut-sheet/shortcut-sheet';
import type { ChannelHandle, CrossfaderHandle } from '../ui/mixer/mixer-panel';
import type { EqBand } from '../audio/mixer/mixer';
import { altKey } from '../ui/key-hints/modifier';
import { playBlip } from '../ui/ui-sounds';

export type DeckId = 'A' | 'B';

/** What a glide key drives: the crossfader, an EQ band or the fader of the selected deck. */
export type GlideTarget = 'crossfader' | 'volume' | EqBand;

export type ShortcutAction =
  | { type: 'selectDeck'; deck: DeckId }
  | { type: 'cue' }
  | { type: 'jumpToCue' }
  | { type: 'togglePlay' }
  | { type: 'sync' }
  /** A tap sets the control moving (see `createGlides`); Shift (`fast`) counts as two taps. */
  | { type: 'glide'; target: GlideTarget; direction: -1 | 1; fast: boolean }
  /** Alt / Option: jump to the next stop that way (an end, or Flat / 80% between). */
  | { type: 'snap'; target: GlideTarget; direction: -1 | 1 }
  /** Q / E: that deck's EQ back to flat (all three bands), whichever deck is selected. */
  | { type: 'flattenEq'; deck: DeckId }
  /** L: the selected deck to the headphones, or back out. */
  | { type: 'phones' }
  | { type: 'centre' }
  | { type: 'nudge'; direction: -1 | 1 }
  | { type: 'genres' }
  | { type: 'hints' }
  /** P: the coach mixes by himself (auto mix), or hands the mix back. */
  | { type: 'autoMix' }
  /** V: a survival set (a rising points goal), or ends it. */
  | { type: 'survival' }
  /** B: a battle (two DJs take turns mixing their own tracks into each other's; the crowd judges), or ends it. */
  | { type: 'battle' }
  /** O: co-op (two DJs take turns mixing into each other's picks), or ends it. */
  | { type: 'coop' }
  | { type: 'sheet' }
  | { type: 'closeSheet' };

/** The parts of a KeyboardEvent the shortcuts look at. */
export interface KeyEventLike {
  key: string;
  /** The physical key: with Option held a Mac types 'å' for A, so Alt chords read this instead. */
  code?: string;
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
  { keys: ['Space'], action: 'Play / pause' },
  { keys: ['S'], action: 'Set cue: mark this spot (never plays or pauses)' },
  { keys: ['X'], action: 'Jump to cue (or 0:00), still playing or paused' },
  { keys: ['-'], action: 'Sync tempo to the other deck' },
  { keys: ['T', 'Y'], action: 'Hold: Deck A / B effect under the mouse (move to play it). Tap: Bypass on / off' },
  { keys: ['A', 'D'], action: 'Fade toward Deck A / B (tap again: faster; the other key slows, then reverses)' },
  { keys: [altKey('A'), altKey('D')], action: 'Snap the crossfader all the way to Deck A / B (or click its A / D end)' },
  { keys: ['C'], action: 'Centre the crossfader' },
  { keys: [',', '.'], action: 'Hold to nudge slower / faster' },
  { keys: ['U', 'I'], action: 'Turn High down / up on the selected deck (taps, like the crossfader)' },
  { keys: ['J', 'K'], action: 'Turn Mid down / up' },
  { keys: ['N', 'M'], action: 'Turn Low down / up' },
  { keys: ['↑', '↓'], action: 'Slide the fader up / down on the selected deck' },
  { keys: ['Q', 'E'], action: "Reset Deck A / B's EQ: High, Mid and Low back to flat (any deck selected)" },
  { keys: ['L'], action: 'Selected deck to the headphones / back out' },
  { keys: ['⇧'], action: 'With any of the keys above: twice as fast' },
  { keys: [altKey('U'), altKey('I')], action: 'Jump to the next stop: kill, Flat or full for EQ (J/K, N/M too); 0, 80% or full for ↑/↓' },
  { keys: ['G'], action: 'Browse by genre for the selected deck' },
  { keys: ['H'], action: 'Show / hide the key hints on the controls' },
  { keys: ['P'], action: 'Auto mix: the coach mixes by himself (touch any control to take it back)' },
  { keys: ['V'], action: 'Survival: keep up with a rising points goal, or end the set' },
  { keys: ['O'], action: 'Co-op: two DJs take turns mixing into each other\'s picks, or end it' },
  { keys: ['B'], action: 'Battle: two DJs mix their own tracks into each other\'s, the crowd judges, or end it' },
  { keys: ['?'], action: 'Show / hide this sheet' },
  { keys: ['Esc'], action: 'Close this sheet' },
];

/** Glide keys only act on the first keydown: a tap, not a hold, speeds them up. */
const NO_REPEAT = new Set([' ', 's', 'x', 'p', 'v', 'b', 'o', '-', '1', '2', 'c', 'g', 'h', '?', 'q', 'e', 'l']);
const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const GLIDE_KEYS: Record<string, { target: GlideTarget; direction: -1 | 1 }> = {
  a: { target: 'crossfader', direction: -1 }, d: { target: 'crossfader', direction: 1 },
  u: { target: 'high', direction: -1 }, i: { target: 'high', direction: 1 },
  j: { target: 'mid', direction: -1 }, k: { target: 'mid', direction: 1 },
  n: { target: 'low', direction: -1 }, m: { target: 'low', direction: 1 },
  ArrowUp: { target: 'volume', direction: 1 }, ArrowDown: { target: 'volume', direction: -1 },
};
const EQ_RESET_KEYS: Record<string, DeckId> = { q: 'A', e: 'B' };

/** The key as the shortcuts name it: lower-case letters, or the physical letter under Alt. */
function keyName(e: KeyEventLike): string {
  if (e.altKey && e.code) {
    const letter = /^Key([A-Z])$/.exec(e.code);
    if (letter) return letter[1].toLowerCase();
  }
  return e.key.length === 1 ? e.key.toLowerCase() : e.key;
}

/** Key → action, ignoring where the event came from. */
function actionForKey(key: string, shift = false, alt = false): ShortcutAction | null {
  const lower = key.length === 1 ? key.toLowerCase() : key;
  const glide = GLIDE_KEYS[lower];
  if (glide) return alt ? { type: 'snap', ...glide } : { type: 'glide', ...glide, fast: shift };
  const eqDeck = EQ_RESET_KEYS[lower];
  if (eqDeck) return { type: 'flattenEq', deck: eqDeck };
  // ←/→ pick the deck with or without Alt / Option, so a snap on one deck can follow a snap on
  // the other without letting go (Nico: Tea!'s kill, then Alt+M on the other deck). That takes
  // Alt+← (Back) from the browser on Windows; Mac's Back is Cmd+[ / Cmd+←.
  if (lower === 'ArrowLeft') return { type: 'selectDeck', deck: 'A' };
  if (lower === 'ArrowRight') return { type: 'selectDeck', deck: 'B' };
  // Every other Alt chord stays the browser's.
  if (alt) return null;
  switch (lower) {
    case '1': return { type: 'selectDeck', deck: 'A' };
    case '2': return { type: 'selectDeck', deck: 'B' };
    case ' ': return { type: 'togglePlay' };
    case 'p': return { type: 'autoMix' };
    case 'v': return { type: 'survival' };
    case 'b': return { type: 'battle' };
    case 'o': return { type: 'coop' };
    case 's': return { type: 'cue' };
    case 'x': return { type: 'jumpToCue' };
    case '-': return { type: 'sync' };
    case 'c': return { type: 'centre' };
    case 'l': return { type: 'phones' };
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
  if (e.defaultPrevented || e.ctrlKey || e.metaKey) return null;
  const target = e.target instanceof Element ? e.target : null;
  if (target?.closest('input:not([type=range]), textarea, select, [contenteditable]:not([contenteditable=false])')) {
    return null;
  }
  // The shortcut sheet, the crate, the genre browser, the tutorial's card and the trick list handle their own keys.
  if (target?.closest('.dojo-shortcuts, .dojo-crate, .dojo-genres, .dojo-tutorial-modal, .dojo-trick-list')) return null;
  // The tempo slider never takes the arrows: they pick the deck and its volume instead.
  if (
    arrowsToSliders && ARROWS.has(e.key) &&
    target?.closest('[role=slider], input[type=range]') && !target.closest('.dojo-deck-tempo')
  ) {
    return null;
  }
  const lower = keyName(e);
  if (e.repeat && (NO_REPEAT.has(lower) || GLIDE_KEYS[lower])) return null;
  return actionForKey(lower, e.shiftKey === true, e.altKey === true);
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
  /** P: auto mix on or off. */
  onAutoMix?: () => void;
  onSurvival?: () => void;
  onBattle?: () => void;
  /** O: co-op on or off. */
  onCoop?: () => void;
}

export function createShortcuts({ decks, crossfader, mixer, sheet, onGenres, onHints, onAutoMix, onSurvival, onBattle, onCoop }: ShortcutsOptions) {
  let active: DeckId = 'A';
  let cueHeld: ShortcutDeck | null = null;
  let nudgeHeld: { deck: ShortcutDeck; key: string } | null = null;
  const glides = createGlides();

  function setActive(id: DeckId) {
    active = id;
    decks.A.setActive(id === 'A');
    decks.B.setActive(id === 'B');
    mixer?.setActive(id);
  }

  function controlFor(target: GlideTarget, deck: DeckId = active): KeyControl | null {
    if (target === 'crossfader') return crossfader;
    const channel = mixer?.channels[deck];
    if (!channel) return null;
    return target === 'volume' ? channel.volume : channel.eq[target];
  }

  function glide(control: KeyControl, direction: -1 | 1, fast: boolean, end?: number) {
    const moving = glides.direction(control) !== 0;
    if (!glides.tap(control, direction, { taps: fast ? 2 : 1, end })) return;
    if (glides.direction(control) !== 0) playBlip('press');
    else if (moving) playBlip('release');
  }

  /** Q / E: stop any EQ glide on that deck and put all three bands back to flat. */
  function flattenEq(deck: DeckId) {
    const channel = mixer?.channels[deck];
    if (!channel) return;
    for (const band of ['high', 'mid', 'low'] as const) glides.stop(channel.eq[band]);
    channel.flattenEqs();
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
      case 'glide': {
        const control = controlFor(action.target);
        if (control) glide(control, action.direction, action.fast);
        break;
      }
      case 'snap': {
        const control = controlFor(action.target);
        if (control) glides.snap(control, action.direction);
        break;
      }
      case 'flattenEq': flattenEq(action.deck); break;
      case 'phones': mixer?.channels[active].togglePhones(); break;
      case 'centre':
        glides.stop(crossfader);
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
      case 'hints': onHints?.(); break;
      case 'autoMix': onAutoMix?.(); break;
      case 'survival': onSurvival?.(); break;
      case 'battle': onBattle?.(); break;
      case 'coop': onCoop?.(); break;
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
      glides.stopAll();
    };
  }

  setActive('A');

  return { install, activate: setActive, getActive: () => active, releaseAll };
}
