import { beatAt, matched, tempoGap, type DeckId, type DeckSnap } from './signals';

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

/** "Deck B 0.4% too slow: tempo slider right.", or null when the speeds match (judged without a held nudge). */
export function speedWords(o: DeckSnap, i: DeckSnap, inId: DeckId): string | null {
  const a = unnudged(o);
  const b = unnudged(i);
  const gap = tempoGap(a, b);
  if (gap === null || matched(a, b)) return null;
  const faster = (b.bpm ?? 0) * (1 + b.tempo / 100) > (a.bpm ?? 0) * (1 + a.tempo / 100);
  return `Deck ${inId} ${pct(gap)} too ${faster ? 'fast: tempo slider left' : 'slow: tempo slider right'}.`;
}

/** Kicks this close (ms) read as locked: the ms readout goes on until then, so the DJ can get as tight as ★★★ needs. */
export const LOCK_MS = 10;

/**
 * Beats the kicks must stay within `LOCK_MS` (speeds matched, no nudge held) before the guide says "Locked." (Nico:
 * sweeping past the spot while nudging is no lock). Until then it says `HOLD_WORDS`.
 */
export const LOCK_HOLD_BEATS = 4;
/** The guide's line while the kicks sit within `LOCK_MS` but haven't held there `LOCK_HOLD_BEATS` yet. */
export const HOLD_WORDS = 'Hold it there.';

/** How far apart two decks' kicks are, in ms (unsigned), or null without both grids. */
export function phaseMs(o: DeckSnap, i: DeckSnap, beat: number): number | null {
  const p = signedPhase(o, i);
  return p === null ? null : Math.abs(p) * beat * 1000;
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
