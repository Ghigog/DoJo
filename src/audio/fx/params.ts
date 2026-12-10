/**
 * The deck FX pad's effects and what the pad's X and Y do to each, pure and audio-free.
 * x and y run 0..1 (left to right, bottom to top); right and up are always "more".
 */

export type EffectId = 'filter' | 'echo' | 'delay' | 'reverb' | 'flanger' | 'phaser';

export interface EffectInfo {
  id: EffectId;
  name: string;
  /** What X and Y are called on the pad. */
  x: string;
  y: string;
}

export const EFFECTS: readonly EffectInfo[] = [
  { id: 'filter', name: 'Filter', x: 'Low ↔ High', y: 'Resonance' },
  { id: 'echo', name: 'Echo', x: 'Time', y: 'Feedback' },
  { id: 'delay', name: 'Delay', x: 'Time', y: 'Feedback' },
  { id: 'reverb', name: 'Reverb', x: 'Size', y: 'Tone' },
  { id: 'flanger', name: 'Flanger', x: 'Speed', y: 'Depth' },
  { id: 'phaser', name: 'Phaser', x: 'Speed', y: 'Depth' },
];

export const effectInfo = (id: EffectId): EffectInfo => EFFECTS.find((e) => e.id === id)!;

/** Used for Echo while the deck has no BPM. */
export const FALLBACK_BPM = 120;

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
/** Exponential sweep from `a` (t = 0) to `b` (t = 1). */
const sweep = (a: number, b: number, t: number) => a * (b / a) ** clamp01(t);
const step = <T>(steps: readonly T[], x: number) =>
  steps[Math.min(steps.length - 1, Math.floor(clamp01(x) * steps.length))];
const beatSeconds = (bpm: number | null) => 60 / (bpm && bpm > 0 ? bpm : FALLBACK_BPM);

/** Half-width of the clean spot in the middle of the Filter's X. */
export const FILTER_DEAD_ZONE = 0.04;

/** Filter: left of centre closes a low-pass, right opens a high-pass; Y is the resonance. */
export function filterParams(x: number, y: number) {
  const d = clamp01(x) - 0.5;
  const t = (Math.abs(d) - FILTER_DEAD_ZONE) / (0.5 - FILTER_DEAD_ZONE);
  const q = 0.7 + clamp01(y) * 11.3;
  return {
    lowpass: d < 0 && t > 0 ? sweep(20000, 150, t) : 20000,
    highpass: d > 0 && t > 0 ? sweep(20, 8000, t) : 20,
    lowpassQ: d < 0 && t > 0 ? q : 0.707,
    highpassQ: d > 0 && t > 0 ? q : 0.707,
  };
}

/** Echo lengths in beats: 1/16, 1/8, 3/16, 1/4, 1/2, 3/4 and 1 bar of 4/4. */
export const ECHO_BEATS = [0.25, 0.5, 0.75, 1, 2, 3, 4] as const;
export const ECHO_LABELS = ['1/16', '1/8', '3/16', '1/4', '1/2', '3/4', '1 bar'] as const;
export const MAX_ECHO_SECONDS = 5.9;

export function echoParams(x: number, y: number, bpm: number | null) {
  const beats = step(ECHO_BEATS, x);
  return {
    beats,
    label: step(ECHO_LABELS, x),
    seconds: Math.min(MAX_ECHO_SECONDS, beats * beatSeconds(bpm)),
    feedback: clamp01(y) * 0.85,
  };
}

/** Delay: free time in milliseconds (not locked to the beat, unlike Echo), 20 ms slapback to 1 s. */
export function delayParams(x: number, y: number) {
  return { seconds: sweep(0.02, 1, x), feedback: clamp01(y) * 0.85 };
}

/** Phaser: four all-pass stages swept by an LFO. */
export function phaserParams(x: number, y: number) {
  const depth = clamp01(y);
  return {
    rate: sweep(0.05, 5, x),
    /** Centre of the sweep in Hz, and how far either side it goes. */
    centre: 900,
    swing: 200 + depth * 650,
    feedback: depth * 0.6,
  };
}

/** Reverb sizes are stepped, so each impulse is made once and kept. */
export const REVERB_STEPS = 8;
export function reverbParams(x: number, y: number) {
  const size = Math.min(REVERB_STEPS - 1, Math.floor(clamp01(x) * REVERB_STEPS));
  return {
    size,
    decay: 0.5 + (size / (REVERB_STEPS - 1)) * 4.5,
    tone: sweep(1200, 16000, y),
  };
}

export function flangerParams(x: number, y: number) {
  const depth = clamp01(y);
  return {
    rate: sweep(0.05, 5, x),
    /** Seconds the delay swings either side of its 4 ms centre. */
    sweep: 0.0003 + depth * 0.0032,
    feedback: 0.2 + depth * 0.55,
  };
}

/** The pad's readout: what X and Y are set to now, in words. */
export function describe(id: EffectId, x: number, y: number, bpm: number | null): { x: string; y: string } {
  const pct = (v: number) => `${Math.round(clamp01(v) * 100)}%`;
  switch (id) {
    case 'filter': {
      const f = filterParams(x, y);
      const hz = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`);
      const xText = f.lowpass < 20000 ? `LP ${hz(f.lowpass)}` : f.highpass > 20 ? `HP ${hz(f.highpass)}` : 'Open';
      return { x: xText, y: pct(y) };
    }
    case 'echo':
      return { x: echoParams(x, y, bpm).label, y: pct(y) };
    case 'delay':
      return { x: `${Math.round(delayParams(x, y).seconds * 1000)} ms`, y: pct(y) };
    case 'reverb':
      return { x: `${reverbParams(x, y).decay.toFixed(1)}s`, y: pct(y) };
    case 'flanger':
      return { x: `${flangerParams(x, y).rate.toFixed(2)} Hz`, y: pct(y) };
    case 'phaser':
      return { x: `${phaserParams(x, y).rate.toFixed(2)} Hz`, y: pct(y) };
  }
}
