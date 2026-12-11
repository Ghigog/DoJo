import { crossfadeGains } from '../../audio/mixer/curves';
import type { Band } from './catalog';

export type DeckId = 'A' | 'B';
export const other = (id: DeckId): DeckId => (id === 'A' ? 'B' : 'A');

/** One deck at one moment, read from the deck and the mixer. */
export interface DeckSnap {
  playing: boolean;
  /** Playhead, in seconds of track. */
  position: number;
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
  | { t: number; deck: DeckId; type: 'load' | 'sync' | 'play' | 'scratch-end' | 'tempo' }
  | { t: number; deck: DeckId; type: 'scratch'; delta: number };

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
