import { beatAt, matched, phaseGap, tempoGap, type DeckId, type DeckSnap } from './signals';

/**
 * The coach's live words for a beatmatch: how far apart two decks' speeds are and which way to slide, or how far
 * apart their kicks are in ms and which nudge key closes the gap. Shared by the lessons and the free-play
 * Marsta! hint. Pure.
 */

/** A deck as its tempo slider sets it, without a held nudge: a nudge is for the beats, not the speed. */
export const unnudged = (d: DeckSnap): DeckSnap => (d.nudge ? { ...d, tempo: d.tempo - d.nudge } : d);

/** Beats deck `i` sits ahead of deck `o` (negative: behind), −0.5..0.5, or null without both grids. */
export function signedPhase(o: DeckSnap, i: DeckSnap): number | null {
  const x = beatAt(o);
  const y = beatAt(i);
  if (x === null || y === null) return null;
  const d = y - x;
  return d - Math.round(d);
}

const pct = (x: number) => `${(Math.abs(x) * 100).toFixed(1)}%`;

/**
 * Speeds this close stay together: the kicks drift under 1/4 beat (Minging!) in 250 beats, longer than any lesson's
 * mix. `matched` (0.3%) is enough for the tricks to count, but drifts apart in about 20 bars (Nico got a Minging!
 * in a lesson at 0.2%). The tempo slider moves in 0.1% steps, so this is always within reach.
 */
export const STEADY = 0.001;
/** The sliders' speeds (without a held nudge) within `STEADY`: matched closely enough not to drift apart. */
export function steadySpeeds(a: DeckSnap, b: DeckSnap): boolean {
  const gap = tempoGap(unnudged(a), unnudged(b));
  return gap !== null && gap <= STEADY;
}

/**
 * "Deck B 0.2% too slow: tempo slider right.", or null once the speeds are `STEADY` (judged without a held nudge):
 * it keeps guiding past `matched`, down to where the kicks won't drift apart.
 */
export function speedWords(o: DeckSnap, i: DeckSnap, inId: DeckId): string | null {
  const a = unnudged(o);
  const b = unnudged(i);
  const gap = tempoGap(a, b);
  if (gap === null || gap <= STEADY) return null;
  const faster = (b.bpm ?? 0) * (1 + b.tempo / 100) > (a.bpm ?? 0) * (1 + a.tempo / 100);
  return `Deck ${inId} ${pct(gap)} too ${faster ? 'fast: tempo slider left' : 'slow: tempo slider right'}.`;
}

/** Kicks this close (ms) read as locked, "Synced!" (Nico: ±20 ms): the ms readout goes on until then. */
export const LOCK_MS = 20;

/**
 * Beats the kicks must stay within `LOCK_MS` (speeds matched, no nudge held) before the guide says "Locked." (Nico:
 * sweeping past the spot while nudging is no lock). Until then it says `HOLD_WORDS`.
 */
export const LOCK_HOLD_BEATS = 4;
/** The guide's line while the kicks sit within `LOCK_MS` but haven't held there `LOCK_HOLD_BEATS` yet. */
export const HOLD_WORDS = 'Hold it there.';

/** Kicks within this many beats count as lined up for the tricks (Marsta!, Blenda!) and the lessons' align step. */
export const LINED_UP = 1 / 8;
/** Beats the decks must stay lined up for it to count: a bar (Marsta!'s hold, the lessons' align step). */
export const LINED_UP_BEATS = 4;

/**
 * The app's one rule for "lined up" (Nico: the lessons follow the same sync rules as free play): speeds matched on
 * the sliders (a held nudge is for the beats) and the kicks within `LINED_UP`. Held `LINED_UP_BEATS`, it's what
 * Marsta! needs, and what the lessons' align step waits for.
 */
export function linedUp(a: DeckSnap, b: DeckSnap): boolean {
  const gap = phaseGap(a, b);
  return matched(unnudged(a), unnudged(b)) && gap !== null && gap <= LINED_UP;
}

/** How far apart two decks' kicks are, in ms (unsigned), or null without both grids. */
export function phaseMs(o: DeckSnap, i: DeckSnap, beat: number): number | null {
  const p = signedPhase(o, i);
  return p === null ? null : Math.abs(p) * beat * 1000;
}

/**
 * The app's one rule for "synced" (Nico: the same everywhere: the header's "Synced!", the guide's "Locked.", every
 * lesson's align step): both playing, the speeds `STEADY`, no nudge held, the kicks within `LOCK_MS` (±20 ms). It
 * counts once it has held `LOCK_HOLD_BEATS` (4) beats; the caller keeps that clock.
 */
export function inSync(o: DeckSnap, i: DeckSnap, beat: number): boolean {
  if (!o.playing || !i.playing || o.nudge || i.nudge || !steadySpeeds(o, i)) return false;
  const ms = phaseMs(o, i, beat);
  return ms !== null && ms <= LOCK_MS;
}

/** "Deck B 45 ms ahead: hold ,", or null within `LOCK_MS` (or without both grids). */
export function phaseWords(o: DeckSnap, i: DeckSnap, inId: DeckId, beat: number): string | null {
  const p = signedPhase(o, i);
  if (p === null) return null;
  const ms = Math.round(Math.abs(p) * beat * 1000);
  if (ms <= LOCK_MS) return null;
  return p > 0 ? `Deck ${inId} ${ms} ms ahead: hold ,` : `Deck ${inId} ${ms} ms behind: hold .`;
}

/**
 * Like `phaseWords`, but the fix is on the record, not a nudge key: a nudge counts as a sync, so Marsta! (and its
 * lessons) line the kicks up by hand. "Deck B 45 ms ahead: hold its record back.", or null within `LOCK_MS`.
 */
export function recordWords(o: DeckSnap, i: DeckSnap, inId: DeckId, beat: number): string | null {
  const p = signedPhase(o, i);
  if (p === null) return null;
  const ms = Math.round(Math.abs(p) * beat * 1000);
  if (ms <= LOCK_MS) return null;
  return p > 0 ? `Deck ${inId} ${ms} ms ahead: hold its record back.` : `Deck ${inId} ${ms} ms behind: push its record on.`;
}
