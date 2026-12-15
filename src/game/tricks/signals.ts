import { crossfadeGains } from '../../audio/mixer/curves';
import type { Band } from './catalog';

export type DeckId = 'A' | 'B';
export const other = (id: DeckId): DeckId => (id === 'A' ? 'B' : 'A');

/** One deck at one moment, read from the deck and the mixer. */
export interface DeckSnap {
  playing: boolean;
  /** Playhead, in seconds of track. */
  position: number;
  /** Track length in seconds; absent or 0 where unknown. */
  duration?: number;
  /** Cue point, in seconds of track. */
  cue: number;
  bpm: number | null;
  /** First beat, in seconds of track. */
  beatOffset: number;
  /** Tempo slider plus nudge, in percent. */
  tempo: number;
  /** The part of `tempo` that is a held nudge (, or .), in percent; 0 or absent when no nudge is held. */
  nudge?: number;
  key: string | null;
  volume: number;
  eq: Record<Band, number>;
}

/** Everything the trick engine reads, sampled about 30 times a second. */
export interface Snapshot {
  /** Seconds, any steady clock. */
  t: number;
  decks: Record<DeckId, DeckSnap>;
  crossfader: number;
  /** Master RMS level, 0..1. */
  level: number;
  /** The selected deck, the one the deck keys (S, Space, N, ↑/↓...) act on; absent where unknown. */
  selected?: DeckId;
}

/** What the DJ's hands did that the snapshots can't show. */
export type ControlEvent =
  /** `nudge`: a nudge key went down (, or .): Marsta! then counts it as synced, not matched by hand. */
  | { t: number; deck: DeckId; type: 'load' | 'sync' | 'play' | 'scratch-end' | 'tempo' | 'nudge' }
  | { t: number; deck: DeckId; type: 'scratch'; delta: number }
  /**
   * Two fingers pushed a playing record on (or held it back) by `delta` seconds without stopping it: lining the kicks
   * up on the record, legal for Marsta!. Not a scratch: no Scratcha! or Backwud! reads it.
   */
  | { t: number; deck: DeckId; type: 'push'; delta: number };

/** Stopped at the end of its track: it played out, rather than being stopped. */
export const atEnd = (d: DeckSnap, slack: number): boolean =>
  !d.playing && !!d.duration && d.position >= d.duration - slack;

/** Gain the channel fader and crossfader give a deck, 0..1. */
export function faderGain(s: Snapshot, id: DeckId): number {
  const g = crossfadeGains(s.crossfader);
  return s.decks[id].volume * (id === 'A' ? g.a : g.b);
}

/** About −24 dB: quieter than this, the room no longer hears the deck. */
export const AUDIBLE_GAIN = 0.06;
/** An EQ band at or under this is killed. */
export const KILLED = -0.9;

/** Heard in the room: playing, faders open, and not both low and mid killed. */
export function audible(s: Snapshot, id: DeckId): boolean {
  const d = s.decks[id];
  return d.playing && faderGain(s, id) > AUDIBLE_GAIN && Math.max(d.eq.low, d.eq.mid) > KILLED;
}

/** Wosha!: a band rolled from up to down over this many beats or more... */
export const WASH_BEATS = 8;
/** ...never falling more than this within any one beat. */
export const WASH_JUMP = 0.3;

/** An EQ band at or over this is "up", at or under `WASH_DOWN` "down" (the engine's UP / DOWN). */
export const WASH_UP = -0.1;
export const WASH_DOWN = -0.7;

/**
 * A wash out as the DJ turned it: from the moment the band started down (from wherever it rested, up) to the
 * moment it got to the bottom (killed) or settled down low. Null until it has: still on its way, or never up.
 * Measured over the whole turn, so a knob taken from Flat to the bottom over 2 bars reads 2 bars (the stretch
 * between "up" and "down" alone is only about 60% of that). Samples are time-ordered, the newest last.
 */
export function washSpan(samples: readonly { t: number; v: number }[], beat: number): { from: number; to: number } | null {
  let u = -1;
  for (let i = samples.length - 1; i >= 0; i--) if (samples[i].v >= WASH_UP) { u = i; break; }
  if (u < 0) return null;
  let k = -1;
  for (let i = u + 1; i < samples.length; i++) if (samples[i].v <= WASH_DOWN) { k = i; break; }
  if (k < 0) return null;
  // The bottom: killed, or still (within a hair) for half a beat once down.
  let to: number;
  let e = -1;
  for (let i = k; i < samples.length; i++) if (samples[i].v <= KILLED) { e = i; break; }
  if (e >= 0) {
    // Killed: on to where the turn stopped (the knob's end, or wherever the hand let go); while it's still
    // turning, so far.
    to = samples[turnEnd(samples, e)].t;
  } else {
    const last = samples[samples.length - 1];
    let still = samples.length - 1;
    while (still > k && Math.abs(samples[still - 1].v - last.v) <= 0.005) still--;
    if (last.t - samples[still].t < beat / 2) return null;
    to = samples[still].t;
  }
  return { from: washStart(samples, u) ?? samples[u].t, to };
}

/**
 * A knob moves in steps of 0.01, so a slow turn (a key glide, an 8-bar drag) holds one value for a few samples
 * at a time. A hold this short is still the same turn; a longer one is the knob at rest.
 */
export const WASH_REST_SECONDS = 0.5;

/** The last sample of the turn down that sample `i` is part of: on while the value keeps falling, short holds included. */
function turnEnd(samples: readonly { t: number; v: number }[], i: number): number {
  let end = i;
  for (let j = i + 1; j < samples.length; j++) {
    if (samples[j].v > samples[j - 1].v + 0.0005) break; // turned back up
    if (samples[j].v < samples[end].v - 0.0005) end = j; // still falling
    else if (samples[j].t - samples[end].t > WASH_REST_SECONDS) break; // at rest
  }
  return end;
}

/**
 * When the band's current turn down started: back from its last "up" sample (index `u`, found when not given)
 * while it was still coming down from higher, short holds on one value included. Null when it was never up.
 */
export function washStart(samples: readonly { t: number; v: number }[], u?: number): number | null {
  let j = u ?? -1;
  if (u === undefined) for (let i = samples.length - 1; i >= 0; i--) if (samples[i].v >= WASH_UP) { j = i; break; }
  if (j < 0) return null;
  let start = j;
  for (let i = j - 1; i >= 0; i--) {
    if (samples[i].v < samples[i + 1].v - 0.0005) break; // lower before: the turn started after this
    if (samples[i].v > samples[start].v + 0.0005) start = i; // higher: the same turn, further back
    else if (samples[start].t - samples[i].t > WASH_REST_SECONDS) break; // at rest before the turn
  }
  return samples[start].t;
}

/** The biggest fall of a value within any one beat, over time-ordered samples. */
export function biggestDrop(samples: readonly { t: number; v: number }[], beat: number): number {
  let worst = 0;
  let j = 0;
  for (let i = 0; i < samples.length; i++) {
    while (j < samples.length - 1 && samples[j].t < samples[i].t + beat) j++;
    worst = Math.max(worst, samples[i].v - samples[j].v);
  }
  return worst;
}

/** BPM as it plays now, tempo included. */
export const playingBpm = (d: DeckSnap) => (d.bpm ? d.bpm * (1 + d.tempo / 100) : null);

/** Seconds per beat as the deck plays now, or null with no BPM. */
export const beatSeconds = (d: DeckSnap) => {
  const bpm = playingBpm(d);
  return bpm ? 60 / bpm : null;
};

/** Beats since the track's first beat (fractional), or null with no BPM. */
export const beatAt = (d: DeckSnap) => (d.bpm ? ((d.position - d.beatOffset) * d.bpm) / 60 : null);

/**
 * Kat!'s on-beat window: ±80 ms, the "good" window of a rhythm game, or ±1/8 beat on slow tracks. A hand
 * hitting a key or a button on a heard beat lands within about this; 1/8 beat alone is only ±45 ms at 168 BPM.
 */
export const KAT_WINDOW_SECONDS = 0.08;
export const katWindowBeats = (beatSecs: number) => Math.max(1 / 8, KAT_WINDOW_SECONDS / beatSecs);

/** How far a beat position is from the nearest beat, 0..0.5 beats. */
export const offBeat = (beats: number) => Math.abs(beats - Math.round(beats));

/** Beats per phrase: 8 bars of 4/4. */
export const PHRASE_BEATS = 32;

/** How far a beat position is from the nearest phrase start, in beats. */
export function offPhrase(beats: number): number {
  const m = ((beats % PHRASE_BEATS) + PHRASE_BEATS) % PHRASE_BEATS;
  return Math.min(m, PHRASE_BEATS - m);
}

/** How far apart the two decks' tempos are, as a fraction, allowing double and half time. */
export function tempoGap(a: DeckSnap, b: DeckSnap): number | null {
  const x = playingBpm(a);
  const y = playingBpm(b);
  if (!x || !y) return null;
  return Math.min(...[1, 2, 0.5].map((k) => Math.abs((x * k) / y - 1)));
}

/** Tempos within 0.3%: beatmatched. */
export const MATCHED = 0.003;
export const matched = (a: DeckSnap, b: DeckSnap) => {
  const gap = tempoGap(a, b);
  return gap !== null && gap <= MATCHED;
};

/** How far apart the two decks' beats land, 0..0.5 beats, or null without both grids. */
export function phaseGap(a: DeckSnap, b: DeckSnap): number | null {
  const x = beatAt(a);
  const y = beatAt(b);
  if (x === null || y === null) return null;
  return offBeat(x - y);
}

/** Swop!: each knob's turn (out's band up to down, in's down to up) at most this many beats long... */
export const SWAP_TURN_BEATS = 2;
/** ...and the second turn starting at most this many beats after the first one ends: one hand on a mouse turns one
 * knob, then reaches for the other. */
export const SWAP_GAP_BEATS = 2;

export interface SwapTurns {
  /** Seconds each turn took. */
  downTook: number;
  upTook: number;
  /** Seconds from the first turn's end to the second's start (0 when they overlap). */
  gap: number;
}

/** The two turns of a swap: out's band from `downFrom` (last up) to `down` (down), in's from `upFrom` to `up`. */
export function swapTurns(downFrom: number, down: number, upFrom: number, up: number): SwapTurns {
  return { downTook: down - downFrom, upTook: up - upFrom, gap: Math.max(0, Math.max(downFrom, upFrom) - Math.min(down, up)) };
}

/** Whether two turns make a Swop!: both quick, the second straight after the first. */
export function swapCounts(t: SwapTurns, beat: number): boolean {
  return t.downTook <= SWAP_TURN_BEATS * beat && t.upTook <= SWAP_TURN_BEATS * beat && t.gap <= SWAP_GAP_BEATS * beat;
}
