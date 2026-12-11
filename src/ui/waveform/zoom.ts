/**
 * Pure maths for the waveform's scratch zoom and its on-beat highlight.
 *
 * While the DJ scratches, the waveform zooms in on the playhead (ZOOM_BEATS beats either side
 * at full zoom) so they can see the beat they are about to drop on; the playhead turns blue
 * whenever it sits within ON_BEAT_FRACTION of a beat, the same window the trick engine
 * counts as on the beat.
 */

import { PHRASE_BEATS } from '../../game/tricks/signals';

/**
 * True when beat `n` of the grid (0 = the first beat, where the music starts) opens an 8-bar section:
 * the same phrases the trick engine and the coach's "New section in N bars" count. Beats before the
 * first one (the grid run back into the intro) count backwards the same way.
 */
export function isSectionStart(n: number): boolean {
  return Number.isInteger(n) && ((n % PHRASE_BEATS) + PHRASE_BEATS) % PHRASE_BEATS === 0;
}

/** Beats per bar: 4/4, as the trick engine counts bars. */
export const BAR_BEATS = 4;

/** True when beat `n` of the grid is the first beat of a bar (a section start is one too). */
export function isBarStart(n: number): boolean {
  return Number.isInteger(n) && ((n % BAR_BEATS) + BAR_BEATS) % BAR_BEATS === 0;
}

/** How far off a beat (in beats) still counts as on it. Same as the trick engine's ON_BEAT. */
export const ON_BEAT_FRACTION = 1 / 8;
/** Beats shown either side of the playhead when fully zoomed in. */
export const ZOOM_BEATS = 2;
/** Seconds shown either side of the playhead when fully zoomed in on a track with no BPM. */
export const ZOOM_SECONDS = 1;

export interface BeatGridLike {
  bpm: number;
  offset: number;
}

/** How far `seconds` is from the nearest beat of the grid, in beats (0 … 0.5); Infinity with no grid. */
export function offBeat(seconds: number, grid: BeatGridLike | null): number {
  if (!grid || !(grid.bpm > 0)) return Infinity;
  const beats = (seconds - grid.offset) / (60 / grid.bpm);
  return Math.abs(beats - Math.round(beats));
}

/** True when `seconds` sits on a beat of the grid (within ON_BEAT_FRACTION of one). */
export function isOnBeat(seconds: number, grid: BeatGridLike | null): boolean {
  return offBeat(seconds, grid) <= ON_BEAT_FRACTION;
}

/** Half the width of the fully zoomed window, in seconds. */
export function zoomHalfSpan(grid: BeatGridLike | null): number {
  return grid && grid.bpm > 0 ? ZOOM_BEATS * (60 / grid.bpm) : ZOOM_SECONDS;
}

/**
 * The stretch of track the waveform shows: the whole track at `amount` 0, a window centred on
 * the playhead at 1, and in between while it zooms. Returns [from, to] in seconds of track.
 */
export function zoomWindow(
  progress: number,
  duration: number,
  halfSpan: number,
  amount: number,
): [number, number] {
  const a = Math.min(1, Math.max(0, amount));
  const from = a * (progress - halfSpan);
  const to = (1 - a) * duration + a * (progress + halfSpan);
  return [from, to];
}

/** Ease in and out, for the zoom's 0 → 1. */
export function ease(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** The loudest peak in [from, to) seconds of a peaks array that spans `duration` seconds; 0 outside the track. */
export function peakIn(peaks: Float32Array, duration: number, from: number, to: number): number {
  if (!(duration > 0) || peaks.length === 0 || to <= 0 || from >= duration) return 0;
  const perSecond = peaks.length / duration;
  const a = Math.max(0, Math.floor(from * perSecond));
  const b = Math.min(peaks.length, Math.max(a + 1, Math.ceil(to * perSecond)));
  let peak = 0;
  for (let i = a; i < b; i++) if (peaks[i] > peak) peak = peaks[i];
  return peak;
}
