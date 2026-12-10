import { guess } from 'web-audio-beat-detector';
import { MAX_TEMPO_PERCENT } from '../deck/tempo';
import { runSliced } from '../sliced';

/**
 * A track's tempo and beat grid: `offset` is the first beat, in seconds of track: the beat where the
 * music starts (beat 1 of bar 1 and of the first phrase), which can be several beats in.
 */
export interface BeatGrid {
  bpm: number;
  offset: number;
}

/**
 * The beat nearest to `seconds` on the grid (quantize): Set cue lands on a beat even when the DJ
 * can't hear it. Never before 0:00 or past `duration` when given.
 */
export function nearestBeat(seconds: number, grid: BeatGrid, duration = Infinity): number {
  if (!(grid.bpm > 0) || !Number.isFinite(seconds)) return seconds;
  const period = 60 / grid.bpm;
  let beat = grid.offset + Math.round((seconds - grid.offset) / period) * period;
  if (beat < 0) beat += period;
  if (beat > duration) beat -= period;
  return beat < 0 ? seconds : beat;
}

/** A detected tempo this close to a whole BPM is that whole BPM (most tracks are made on one). */
const SNAP_BPM = 0.02;
/** The first-beat search reads the bass at this rate, after a low-pass. */
const GRID_RATE = 4000;
const GRID_LOWPASS_HZ = 150;
/** Energy frames for the onset search, in samples at GRID_RATE (2.5 ms). */
const HOP = 10;

/**
 * The tempo to use from the detector's answer. Its `bpm` is rounded to a whole number, which
 * puts a 127.6 BPM track's grid 0.4 beats out after a minute; its unrounded `tempo` is kept,
 * snapped to the whole number when it is within 0.02.
 */
export function preciseBpm(found: { bpm: number; tempo?: number }): number {
  const t = found.tempo;
  if (typeof t !== 'number' || !Number.isFinite(t) || t <= 0 || Math.abs(t - found.bpm) > 1) return found.bpm;
  const whole = Math.round(t);
  return Math.abs(t - whole) <= SNAP_BPM ? whole : Math.round(t * 100) / 100;
}

/**
 * Where the beats fall, from low-passed audio: every bass onset (a rise in energy) votes for its
 * place within the beat, over the whole track, and the place with the most votes is the beat.
 * Returns where the beats fall within one beat, in seconds, 0 ≤ phase < one beat (`firstBeat` then
 * finds the first one that sounds). Stepped for `runSliced`.
 */
export function* beatPhase(bass: Float32Array, rate: number, bpm: number): Generator<void, number> {
  const period = 60 / bpm;
  const hopSeconds = HOP / rate;
  const bins = Math.max(8, Math.round(period / hopSeconds));
  const votes = new Float64Array(bins);
  let prev = 0;
  const frames = Math.floor(bass.length / HOP);
  for (let f = 0; f < frames; f++) {
    let e = 0;
    for (let i = f * HOP, end = i + HOP; i < end; i++) e += bass[i] * bass[i];
    const rise = e - prev;
    prev = e;
    if (rise > 0) {
      const phase = ((f * hopSeconds) % period) / period;
      votes[Math.floor(phase * bins) % bins] += rise;
    }
    if (f % 4096 === 0) yield;
  }
  // Smooth over ±2 bins (±5 ms) so one stray frame doesn't win.
  let best = 0;
  let bestScore = -Infinity;
  for (let b = 0; b < bins; b++) {
    let score = 0;
    for (let k = -2; k <= 2; k++) score += votes[(b + k + bins) % bins] * (3 - Math.abs(k));
    if (score > bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return (best / bins) * period;
}

/** A window this many dB below the track's average level is silence (or hiss): the music hasn't started. */
const SILENCE_DB = -30;
/** Windows for finding where the music starts, in seconds (10 ms). */
const START_WINDOW = 0.01;

/**
 * Where the music starts, in seconds: the first 10 ms window within 30 dB of the track's average
 * level, so leading silence and hiss don't count. 0 for a track that is silent throughout.
 * Stepped for `runSliced`.
 */
export function* soundStart(channels: Float32Array[], rate: number): Generator<void, number> {
  const length = channels[0]?.length ?? 0;
  if (!length) return 0;
  // The average level, from every 16th sample: plenty for a loudness reference.
  let sum = 0;
  let count = 0;
  for (const ch of channels) {
    for (let i = 0; i < length; i += 16) {
      sum += ch[i] * ch[i];
      if (++count % 65536 === 0) yield;
    }
  }
  const meanSquare = sum / Math.max(1, count);
  const threshold = Math.max(meanSquare * 10 ** (SILENCE_DB / 10), 1e-10);
  const win = Math.max(1, Math.round(START_WINDOW * rate));
  for (let start = 0; start < length; start += win) {
    const end = Math.min(length, start + win);
    let e = 0;
    for (const ch of channels) for (let i = start; i < end; i++) e += ch[i] * ch[i];
    if (e / ((end - start) * channels.length) >= threshold) return start / rate;
    if ((start / win) % 256 === 255) yield;
  }
  return 0;
}

/**
 * The grid's first beat: the beat nearest where the music starts, so beat 1, bar 1 and the first
 * phrase are where the track starts playing, not in the silence before it. `phase` is where the
 * beats fall within one beat (`beatPhase`). A beat a few ms before 0:00 counts as 0:00.
 */
export function firstBeat(phase: number, bpm: number, start: number): number {
  const period = 60 / bpm;
  let beat = phase + Math.round((start - phase) / period) * period;
  if (beat < 0) beat = beat > -period / 8 ? 0 : beat + period;
  return beat;
}

/** The track's bass at GRID_RATE, mono, rendered off the main thread. */
async function renderBass(buffer: AudioBuffer): Promise<Float32Array | null> {
  if (typeof OfflineAudioContext !== 'function') return null;
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(buffer.duration * GRID_RATE)), GRID_RATE);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = GRID_LOWPASS_HZ;
  source.connect(lowpass).connect(ctx.destination);
  source.start();
  return (await ctx.startRendering()).getChannelData(0);
}

/** Detects a track's BPM and first beat, or null when they can't be found. */
export async function analyseBeat(buffer: AudioBuffer): Promise<BeatGrid | null> {
  try {
    const found = (await guess(buffer)) as { bpm: number; offset: number; tempo?: number };
    if (!Number.isFinite(found.bpm) || found.bpm <= 0) return null;
    const bpm = preciseBpm(found);
    // The detector's own offset is its first loud peak, folded back by the rounded BPM: it can sit
    // a quarter beat or more off. Find the beat from the whole track instead when we can.
    let offset = Number.isFinite(found.offset) && found.offset >= 0 ? found.offset : 0;
    try {
      const bass = await renderBass(buffer);
      const phase = bass ? await runSliced(beatPhase(bass, GRID_RATE, bpm)) : offset;
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
      offset = firstBeat(phase, bpm, await runSliced(soundStart(channels, buffer.sampleRate)));
    } catch {
      // keep the detector's offset
    }
    return { bpm, offset };
  } catch {
    return null;
  }
}

/** Detects a track's BPM, or null when it can't be found. */
export async function analyseBpm(buffer: AudioBuffer): Promise<number | null> {
  try {
    const found = (await guess(buffer)) as { bpm: number; tempo?: number };
    return Number.isFinite(found.bpm) && found.bpm > 0 ? preciseBpm(found) : null;
  } catch {
    return null;
  }
}

/** Tempo percent that would make this deck's BPM equal the other deck's current BPM (unclamped). */
export function rawSyncPercent(ownBpm: number, otherBpm: number, otherTempoPercent: number): number {
  return ((otherBpm * (1 + otherTempoPercent / 100)) / ownBpm - 1) * 100;
}

/** Same as `rawSyncPercent`, clamped to the ±20% tempo range. */
export function syncTempoPercent(ownBpm: number, otherBpm: number, otherTempoPercent: number): number {
  const raw = rawSyncPercent(ownBpm, otherBpm, otherTempoPercent);
  return Math.min(MAX_TEMPO_PERCENT, Math.max(-MAX_TEMPO_PERCENT, raw));
}
