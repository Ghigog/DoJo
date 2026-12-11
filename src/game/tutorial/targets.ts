import type { TrickId } from '../tricks/catalog';
import type { DeckId } from '../tricks/signals';

/**
 * Which controls the coach points at for each lesson step: the app marks them while the step is open, so
 * "Press play on deck B" lights deck B's Play button. Pure data, kept apart from `lessons.ts` so the
 * lesson copy and pacing can change without touching it (a test checks every step has an entry).
 */

/** A control the app can find on screen: one deck's or the mixer's (`deck` null for the crossfader). */
export type Control =
  | 'badge' | 'play' | 'cue' | 'sync' | 'tempo' | 'nudge' | 'disc'
  | 'fader' | 'high' | 'mid' | 'low'
  | 'crossfader' | 'crossfader-end';

export interface Target {
  /** The deck the control belongs to (or, for a crossfader end, the deck it snaps to); null for the crossfader. */
  deck: DeckId | null;
  control: Control;
}

type Role = 'in' | 'out';
type Spec = readonly (readonly [Role | null, Control])[];

const IN = (control: Control) => ['in', control] as const;
const OUT = (control: Control) => ['out', control] as const;

/** Steps that read the same in every lesson, by step id. */
const STEPS: Record<string, Spec> = {
  'fader-down': [IN('fader')],
  // Novice basics.
  'meet-deck': [OUT('badge'), OUT('play')],
  'pick-in': [IN('badge')],
  'pick-out': [OUT('badge')],
  'fader-key-down': [IN('fader')],
  'fader-key-up': [IN('fader')],
  'eq-drag': [IN('low'), IN('mid'), IN('high')],
  'eq-scroll': [IN('low')],
  'play-in': [IN('play')],
  sync: [IN('sync')],
  // Hold , or . : the nudge keys sit on the tempo row.
  align: [IN('nudge')],
  'kill-in-low': [IN('low')],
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
  'do-raida-fader': [OUT('fader')],
  'do-kat-fader': [OUT('fader')],
  // The lesson's trick itself.
  'do-raida': [[null, 'crossfader']],
  'do-blenda': [],
  'do-swop:low': [OUT('low'), IN('low')],
  'do-drop': [IN('play')],
  'do-kat': [IN('crossfader-end')],
  'do-wosha:high': [OUT('high')],
  'do-marsta': [IN('fader')],
  'do-backwud': [OUT('disc'), OUT('fader')],
  'do-chop:low': [OUT('low')],
  'do-scratcha': [IN('fader'), IN('disc')],
  'do-dabbul': [IN('play')],
  // After the double drop: the old track's bass goes, the nudge keys sit on the new deck's tempo row.
  'out-low-down': [OUT('low'), IN('nudge')],
};

/** "Land it" reads differently per lesson, so it's keyed by trick. */
const BLEND_OUT: Spec = [IN('low'), OUT('low'), OUT('fader')];
const LAND: Record<TrickId, Spec> = {
  raida: [IN('low')],
  blenda: BLEND_OUT,
  swop: [OUT('fader')],
  drop: BLEND_OUT,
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

/** The spec for a step, or undefined when no entry exists (a test keeps every lesson step covered). */
export function targetSpec(trick: TrickId, stepId: string): Spec | undefined {
  return stepId === 'land' ? LAND[trick] : STEPS[stepId];
}

/** The controls to mark for a step, with the lesson's outgoing deck `out`. */
export function targetsFor(trick: TrickId | null, stepId: string | null, out: DeckId | null): Target[] {
  if (!trick || !stepId || !out) return [];
  const spec = targetSpec(trick, stepId) ?? [];
  const inn: DeckId = out === 'A' ? 'B' : 'A';
  return spec.map(([role, control]) => ({ deck: role === 'in' ? inn : role === 'out' ? out : null, control }));
}
