import { crossfadeGains } from '../../audio/mixer/curves';
import type { Band, TrickId } from '../tricks/catalog';
import type { DeckId, Snapshot } from '../tricks/signals';

/**
 * Which controls the coach points at for each lesson step: the app marks them while the step is open, so
 * "Press play on deck B" lights deck B's Play button. Pure data, kept apart from `lessons.ts` so the
 * lesson copy and pacing can change without touching it (a test checks every step has an entry).
 */

/** A control the app can find on screen: one deck's or the mixer's (`deck` null for the crossfader). */
export type Control =
  | 'badge' | 'play' | 'cue' | 'to-cue' | 'sync' | 'tempo' | 'nudge' | 'disc'
  | 'fader' | 'high' | 'mid' | 'low'
  | 'crossfader' | 'crossfader-end';

export interface Target {
  /** The deck the control belongs to (or, for a crossfader end, the deck it snaps to); null for the crossfader. */
  deck: DeckId | null;
  control: Control;
  /**
   * Which way the step wants it moved, where that is plain: a fader or knob 'up' or 'down' (a knob's up is back to
   * flat), the crossfader toward a deck. The coach's mark shows it as a dot travelling that way.
   */
  way?: Way;
}

/** 'up' / 'down' for a fader or knob; a deck for the crossfader (toward that deck's end), or 'centre'. */
export type Way = 'up' | 'down' | DeckId | 'centre';

type Role = 'in' | 'out';
type Spec = readonly (readonly [Role | null, Control])[];

const IN = (control: Control) => ['in', control] as const;
const OUT = (control: Control) => ['out', control] as const;

/** Steps that read the same in every lesson, by step id. */
const STEPS: Record<string, Spec> = {
  'fader-down': [IN('fader')],
  // Basics: every control on the lesson's own deck (`out`), and picking the other deck and back.
  'play-out': [OUT('play')],
  'b-play': [OUT('play')],
  'b-stop': [OUT('play')],
  'b-cue': [OUT('cue')],
  'b-to-cue': [OUT('to-cue')],
  'pick-in': [IN('badge')],
  'pick-out': [OUT('badge')],
  'b-fader-down': [OUT('fader')],
  'b-fader-up': [OUT('fader')],
  'b-xfade-in': [[null, 'crossfader'], IN('crossfader-end')],
  'b-xfade-out': [[null, 'crossfader'], OUT('crossfader-end')],
  'b-xfade-centre': [[null, 'crossfader']],
  'b-eq-drag': [OUT('low'), OUT('mid'), OUT('high')],
  'b-eq-scroll': [OUT('low')],
  'b-eq-key': [OUT('low')],
  'b-eq-flat': [OUT('low'), OUT('mid'), OUT('high')],
  'b-scratch-drag': [OUT('disc')],
  'b-scratch-scroll': [OUT('disc')],
  'b-hold': [OUT('disc')],
  'b-let-go': [OUT('disc')],
  'b-tempo-up': [OUT('tempo')],
  'b-tempo-reset': [OUT('tempo')],
  'b-nudge': [OUT('nudge')],
  'play-in': [IN('play')],
  sync: [IN('sync')],
  // Hold , or . : the nudge keys sit on the tempo row.
  align: [IN('nudge')],
  // By ear: the kicks go in line on the record.
  'align-hand': [IN('disc')],
  'kill-in-low': [IN('low')],
  'kill-out-low': [OUT('low')],
  // Bringing a deck in: its fader and the crossfader, and only the one that's short stays marked (`MET`).
  'bring-in-up': [IN('fader'), [null, 'crossfader']],
  'cue-beat': [IN('play'), IN('cue')],
  'cue-phrase': [IN('play'), IN('cue')],
  'open-paused': [IN('fader'), [null, 'crossfader']],
  'xfade-out': [[null, 'crossfader'], OUT('crossfader-end')],
  'in-volume-up': [IN('fader')],
  // The app moves the slider itself; nothing to point at.
  'tempo-off': [],
  'match-ear': [IN('tempo')],
  'in-low-up': [IN('low')],
  // Combo lessons.
  'kill-in-all': [IN('low'), IN('mid'), IN('high')],
  'in-low-down': [IN('low')],
  'do-swop:mid': [OUT('mid'), IN('mid')],
  'do-swop:high': [OUT('high'), IN('high')],
  'do-wosha:mid': [OUT('mid')],
  'do-wosha:low': [OUT('low'), IN('low')],
  'do-raida-fader': [OUT('fader')],
  // The lesson's trick itself.
  'do-raida': [[null, 'crossfader']],
  'do-blenda': [],
  'do-swop:low': [OUT('low'), IN('low')],
  'do-drop': [IN('play')],
  'do-kat': [IN('crossfader-end')],
  'do-wosha:high': [OUT('high')],
  'do-marsta': [IN('fader'), [null, 'crossfader']],
  // The Marsta! lesson's end: the kicks held in line on the record.
  'hold-marsta': [IN('disc')],
  'do-backwud': [OUT('disc'), OUT('fader')],
  'do-chop:low': [OUT('low')],
  'do-scratcha': [IN('fader'), [null, 'crossfader'], IN('disc')],
  'do-dabbul': [IN('play')],
  // After a lesson's mix lands with the playing deck's EQ still down (the tutor's restore step).
  'eq-up': [IN('low'), IN('mid'), IN('high')],
  // After the double drop: the old track's bass goes, the nudge keys sit on the new deck's tempo row.
  'out-low-down': [OUT('low'), IN('nudge')],
  // Tea!: the old Low back up after the chops, ready for a real swap.
  'out-low-back-up': [OUT('low')],
};

/** "Land it" reads differently per lesson, so it's keyed by trick. */
const BLEND_OUT: Spec = [IN('low'), OUT('low'), OUT('fader')];
const LAND: Record<TrickId, Spec> = {
  raida: [IN('low')],
  blenda: BLEND_OUT,
  swop: [OUT('fader')],
  drop: [OUT('fader')],
  kat: [],
  wosha: BLEND_OUT,
  marsta: BLEND_OUT,
  backwud: [],
  chop: BLEND_OUT,
  scratcha: BLEND_OUT,
  dabbul: [OUT('fader')],
};

/** Steps that teach picking a deck: the coach must not pick it for the DJ. */
export const PICK_STEPS: ReadonlySet<string> = new Set(['pick-in', 'pick-out']);

/** Which way each control should go, by step id and "role:control" ('in' for the crossfader: toward the new deck). */
const WAYS: Record<string, Record<string, 'up' | 'down' | 'in' | 'out' | 'centre'>> = {
  'fader-down': { 'in:fader': 'down' },
  'b-fader-down': { 'out:fader': 'down' },
  'b-fader-up': { 'out:fader': 'up' },
  'b-xfade-in': { 'null:crossfader': 'in' },
  'b-xfade-out': { 'null:crossfader': 'out' },
  'b-eq-drag': { 'out:low': 'down' },
  'b-eq-scroll': { 'out:low': 'up' },
  'b-eq-key': { 'out:low': 'down' },
  'kill-in-low': { 'in:low': 'down' },
  'kill-out-low': { 'out:low': 'down' },
  'in-low-down': { 'in:low': 'down' },
  'kill-in-all': { 'in:low': 'down', 'in:mid': 'down', 'in:high': 'down' },
  // Both decks heard: the crossfader goes to the middle, not over to the new deck's end (that would cut the old one).
  'bring-in-up': { 'in:fader': 'up', 'null:crossfader': 'centre' },
  'open-paused': { 'in:fader': 'up', 'null:crossfader': 'centre' },
  'xfade-out': { 'null:crossfader': 'out' },
  'in-volume-up': { 'in:fader': 'up' },
  'in-low-up': { 'in:low': 'up' },
  'do-raida': { 'null:crossfader': 'in' },
  'do-raida-fader': { 'out:fader': 'down' },
  'do-swop:low': { 'out:low': 'down', 'in:low': 'up' },
  'do-swop:mid': { 'out:mid': 'down', 'in:mid': 'up' },
  'do-swop:high': { 'out:high': 'down', 'in:high': 'up' },
  'do-wosha:high': { 'out:high': 'down' },
  'do-wosha:mid': { 'out:mid': 'down' },
  'do-wosha:low': { 'out:low': 'down', 'in:low': 'up' },
  'do-marsta': { 'in:fader': 'up', 'null:crossfader': 'centre' },
  'do-scratcha': { 'in:fader': 'up', 'null:crossfader': 'centre' },
  'out-low-down': { 'out:low': 'down' },
  'out-low-back-up': { 'out:low': 'up' },
  'eq-up': { 'in:low': 'up', 'in:mid': 'up', 'in:high': 'up' },
};

/** The landing step's ways, by trick (the landing's controls are LAND's). */
const BLEND_OUT_WAYS = { 'in:low': 'up', 'out:low': 'down', 'out:fader': 'down' } as const;
const LAND_WAYS: Partial<Record<TrickId, Record<string, 'up' | 'down'>>> = {
  raida: { 'in:low': 'up' },
  swop: { 'out:fader': 'down' },
  dabbul: { 'out:fader': 'down' },
  drop: { 'out:fader': 'down' },
  blenda: BLEND_OUT_WAYS, wosha: BLEND_OUT_WAYS, marsta: BLEND_OUT_WAYS, chop: BLEND_OUT_WAYS, scratcha: BLEND_OUT_WAYS,
};

/** The spec for a step, or undefined when no entry exists (a test keeps every lesson step covered). */
export function targetSpec(trick: TrickId, stepId: string): Spec | undefined {
  return stepId === 'land' ? LAND[trick] : STEPS[stepId];
}

/** The controls to mark for a step, with the lesson's outgoing deck `out`. */
export function targetsFor(trick: TrickId | null, stepId: string | null, out: DeckId | null): Target[] {
  if (!trick || !stepId || !out) return [];
  const spec = targetSpec(trick, stepId) ?? [];
  const inn: DeckId = out === 'A' ? 'B' : 'A';
  const ways: Record<string, string> = (stepId === 'land' ? LAND_WAYS[trick] : WAYS[stepId]) ?? {};
  return spec.map(([role, control]) => {
    const deck = role === 'in' ? inn : role === 'out' ? out : null;
    const w = ways[`${role}:${control}`];
    const way = (w === 'in' ? inn : w === 'out' ? out : w) as Way | undefined;
    return way ? { deck, control, way } : { deck, control };
  });
}

/** A deck is in once fader × crossfader reaches this (the bring-in steps' bar). */
export const IN_GAIN = 0.5;
/** Under this, a fader or the crossfader's side of a deck is what holds it back (the crossfader's middle is 0.707). */
const SHORT = 0.7;

/** Which of a deck's two volume controls keep it out of the room. */
export interface Short {
  fader: boolean;
  crossfader: boolean;
}

/**
 * What holds deck `id` back from `need` (fader × crossfader): its channel fader, the crossfader, or both; null when
 * it's already there. When neither is low on its own, the lower one is named, so there's always one to move.
 */
export function shortOf(s: Snapshot, id: DeckId, need = IN_GAIN): Short | null {
  const g = crossfadeGains(s.crossfader);
  const x = id === 'A' ? g.a : g.b;
  const v = s.decks[id].volume;
  if (v * x >= need) return null;
  const fader = v < SHORT;
  const crossfader = x < SHORT;
  if (fader || crossfader) return { fader, crossfader };
  return v <= x ? { fader: true, crossfader: false } : { fader: false, crossfader: true };
}

const UP = -0.1;
const DOWN = -0.7;
type Ids = { in: DeckId; out: DeckId };
type Met = (s: Snapshot, ids: Ids) => boolean;
/** The new deck's fader / the crossfader no longer what keeps it out (`shortOf`). */
const faderIn: Met = (s, ids) => !shortOf(s, ids.in)?.fader;
const xfadeIn: Met = (s, ids) => !shortOf(s, ids.in)?.crossfader;
const bringIn = { 'in:fader': faderIn, 'null:crossfader': xfadeIn };
const bandUp = (role: Role, band: Band): Met => (s, ids) => s.decks[ids[role]].eq[band] >= UP;
const bandDown = (role: Role, band: Band): Met => (s, ids) => s.decks[ids[role]].eq[band] <= DOWN;

/**
 * A step's part already done, by step id and "role:control" ("null:crossfader" for the crossfader): its ring goes,
 * so only what is still left stays marked (Nico). Controls with no entry stay marked until the step moves on.
 */
const MET: Record<string, Record<string, Met>> = {
  'bring-in-up': bringIn,
  'open-paused': bringIn,
  'do-marsta': bringIn,
  'do-scratcha': bringIn,
  'kill-in-all': { 'in:low': bandDown('in', 'low'), 'in:mid': bandDown('in', 'mid'), 'in:high': bandDown('in', 'high') },
  'do-swop:low': { 'out:low': bandDown('out', 'low'), 'in:low': bandUp('in', 'low') },
  'do-swop:mid': { 'out:mid': bandDown('out', 'mid'), 'in:mid': bandUp('in', 'mid') },
  'do-swop:high': { 'out:high': bandDown('out', 'high'), 'in:high': bandUp('in', 'high') },
  'out-low-down': { 'out:low': bandDown('out', 'low') },
  'eq-up': { 'in:low': bandUp('in', 'low'), 'in:mid': bandUp('in', 'mid'), 'in:high': bandUp('in', 'high') },
  'do-wosha:low': { 'in:low': bandUp('in', 'low') },
  // "Swap the Lows, then fade deck A out": each Low goes once it's where it should be.
  land: { 'in:low': bandUp('in', 'low'), 'out:low': bandDown('out', 'low') },
};

/** `targetsFor`, less the controls whose part of the step the snapshot shows already done. */
export function pendingTargets(trick: TrickId | null, stepId: string | null, out: DeckId | null, s: Snapshot | null): Target[] {
  const all = targetsFor(trick, stepId, out);
  const met = stepId ? MET[stepId] : undefined;
  if (!s || !met || !out) return all;
  const ids: Ids = { out, in: out === 'A' ? 'B' : 'A' };
  return all.filter((t) => {
    const role = t.deck === null ? 'null' : t.deck === ids.in ? 'in' : 'out';
    const check = met[`${role}:${t.control}`];
    return !check || !check(s, ids);
  });
}
