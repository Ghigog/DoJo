import { beatSeconds, other, type DeckId, type DeckSnap, type Snapshot } from '../../game/tricks/signals';
import { HOLD_WORDS, inSync, LOCK_HOLD_BEATS, signedPhase, speedWords, steadySpeeds, unnudged } from '../../game/tricks/match-words';

/**
 * The match view's readings, pure: how far a deck's kicks sit from the other deck's (by the app's one sync rule,
 * `inSync` in match-words.ts), where each deck's beats fall around now, and the words to show.
 */

export interface KickGap {
  /** Milliseconds this deck's kicks land ahead of the other deck's (negative: behind). */
  ms: number;
  /** The other deck's beat, in seconds as it plays (unnudged). */
  beat: number;
  /** Synced by the app's one rule right now (speeds steady, no nudge held, within ±20 ms). */
  synced: boolean;
  /** The sliders' speeds match closely enough not to drift (`steadySpeeds`). */
  steady: boolean;
}

/** This deck against the other one, or null unless both have a beat grid and the other is playing. */
export function kickGap(snap: Snapshot, id: DeckId): KickGap | null {
  const d = snap.decks[id];
  const o = snap.decks[other(id)];
  if (!o.playing) return null;
  const beat = beatSeconds(unnudged(o));
  const p = signedPhase(o, d);
  if (beat === null || p === null) return null;
  return { ms: p * beat * 1000, beat, synced: inSync(o, d, beat), steady: steadySpeeds(o, d) };
}

/**
 * Seconds from now (as heard) to each of a deck's beats within `span` seconds either way, at the speed it plays (a held
 * nudge included). Empty without a grid.
 */
export function beatTimes(d: DeckSnap, span: number): number[] {
  if (!d.bpm) return [];
  const rate = 1 + d.tempo / 100;
  if (rate <= 0) return [];
  const beat = 60 / d.bpm; // seconds of track
  const first = Math.ceil((d.position - span * rate - d.beatOffset) / beat);
  const out: number[] = [];
  for (let k = first; ; k++) {
    const at = (d.beatOffset + k * beat - d.position) / rate;
    if (at > span) break;
    if (at >= -span) out.push(at);
  }
  return out;
}

/** Keeps the "Locked" clock: synced readings in a row, held `LOCK_HOLD_BEATS` beats (like the header's Synced!). */
export function createLockClock() {
  let since: number | null = null;
  return {
    /** One reading at time `t`; true once the lock has held. */
    read(t: number, gap: KickGap | null): boolean {
      if (!gap?.synced) {
        since = null;
        return false;
      }
      since ??= t;
      return t - since >= LOCK_HOLD_BEATS * gap.beat;
    },
  };
}

export interface MatchWords {
  /** The big line: "Locked", "12 ms", or "B 36 ms behind". */
  head: string;
  /** The small line under it. */
  sub: string;
  /** Green: synced (held or not yet). */
  good: boolean;
}

/** What the view says for deck `id`. */
export function matchWords(snap: Snapshot, id: DeckId, gap: KickGap, locked: boolean): MatchWords {
  const ms = Math.round(Math.abs(gap.ms));
  if (locked) return { head: 'Locked', sub: `${ms} ms`, good: true };
  if (gap.synced) return { head: `${ms} ms`, sub: HOLD_WORDS, good: true };
  const head = `${id} ${ms} ms ${gap.ms < 0 ? 'behind' : 'ahead'}`;
  if (!gap.steady) {
    const words = speedWords(snap.decks[other(id)], snap.decks[id], id);
    return { head, sub: words ? words.replace(/^Deck \S+ /, 'Speed ') : 'Speeds apart.', good: false };
  }
  const nudged = snap.decks[id].nudge || snap.decks[other(id)].nudge;
  if (nudged) return { head, sub: 'Nudging…', good: false };
  return { head, sub: gap.ms < 0 ? 'Push the record on.' : 'Hold the record back.', good: false };
}
