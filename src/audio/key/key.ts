/**
 * Musical key detection, no dependencies: a chromagram (energy per pitch class)
 * from FFT frames of a mono, downsampled copy of the track, matched against
 * major and minor key profiles. Keys are shown in Camelot notation ("8A" =
 * A minor), where neighbours on the wheel mix well.
 */

import { runAll, runSliced } from '../sliced';

export type Mode = 'major' | 'minor';

export interface MusicalKey {
  /** Pitch class of the tonic, 0 = C … 11 = B. */
  tonic: number;
  mode: Mode;
}

export const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

/**
 * Key profiles from Temperley (2001, "What's key for key?"): steadier than
 * Krumhansl's on minor keys, which dance music leans on.
 */
const MAJOR = [5.0, 2.0, 3.5, 2.0, 4.5, 4.0, 2.0, 4.5, 2.0, 3.5, 1.5, 4.0];
const MINOR = [5.0, 2.0, 3.5, 4.5, 2.0, 4.0, 2.0, 4.5, 3.5, 2.0, 1.5, 4.0];

function pearson(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((s, x) => s + x, 0) / n;
  const mb = b.reduce((s, x) => s + x, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

/** The best-fitting key for a 12-bin chroma (C first), with its correlation; null for silence. */
export function keyFromChroma(chroma: number[]): (MusicalKey & { score: number }) | null {
  if (chroma.length !== 12 || !chroma.some((x) => x > 0)) return null;
  let best: (MusicalKey & { score: number }) | null = null;
  for (let tonic = 0; tonic < 12; tonic++) {
    // Rotate the chroma so the candidate tonic comes first.
    const rotated = chroma.map((_, i) => chroma[(i + tonic) % 12]);
    for (const [mode, profile] of [['major', MAJOR], ['minor', MINOR]] as const) {
      const score = pearson(rotated, profile);
      if (!best || score > best.score) best = { tonic, mode, score };
    }
  }
  return best;
}

function* keySteps(buffer: KeyBuffer): Generator<void, (MusicalKey & { score: number }) | null> {
  const { samples, sampleRate } = yield* monoSteps(buffer);
  return keyFromChroma(yield* chromagramSteps(samples, sampleRate));
}

// ---- Camelot wheel ----

/** Camelot number for each major tonic (C = 8B); a minor key takes its relative major's number. */
const CAMELOT_MAJOR = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1];

/** "8A" for A minor, "8B" for C major. */
export function camelot(key: MusicalKey): string {
  const relativeMajor = key.mode === 'major' ? key.tonic : (key.tonic + 3) % 12;
  return `${CAMELOT_MAJOR[relativeMajor]}${key.mode === 'major' ? 'B' : 'A'}`;
}

/** "A minor", "E♭ major". */
export function keyName(key: MusicalKey): string {
  return `${NOTE_NAMES[key.tonic]} ${key.mode}`;
}

/** Parses "8A" / "12B"; null for anything else. */
export function parseCamelot(code: string | null | undefined): { n: number; letter: 'A' | 'B' } | null {
  const m = /^(1[0-2]|[1-9])([AB])$/.exec(code ?? '');
  return m ? { n: Number(m[1]), letter: m[2] as 'A' | 'B' } : null;
}

/** The key behind a Camelot code. */
export function keyFromCamelot(code: string): MusicalKey | null {
  const c = parseCamelot(code);
  if (!c) return null;
  const major = CAMELOT_MAJOR.indexOf(c.n);
  return c.letter === 'B' ? { tonic: major, mode: 'major' } : { tonic: (major + 9) % 12, mode: 'minor' };
}

/**
 * How two keys mix: 'same' key, a 'near' one (one step round the wheel, or the
 * relative major/minor), or null. Tempo changes on the decks shift pitch a
 * little, but it stays the same key for this purpose.
 */
export function harmonicMatch(a: string | null | undefined, b: string | null | undefined): 'same' | 'near' | null {
  const x = parseCamelot(a);
  const y = parseCamelot(b);
  if (!x || !y) return null;
  if (x.n === y.n && x.letter === y.letter) return 'same';
  if (x.n === y.n) return 'near';
  const step = Math.min((x.n - y.n + 12) % 12, (y.n - x.n + 12) % 12);
  return x.letter === y.letter && step === 1 ? 'near' : null;
}

// ---- Chromagram ----

/** In-place radix-2 FFT. `re` and `im` have a power-of-two length. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

export const FRAME = 8192;
/** Pitches counted: C2 (65 Hz) to C7 (2093 Hz); bass and melody, not the hi-hats. */
const LOW_HZ = 65;
const HIGH_HZ = 2100;

/**
 * Energy per pitch class over the whole signal: Hann-windowed FFT frames, each
 * bin's magnitude added to its nearest pitch class, each frame normalised so
 * loud passages don't drown quiet ones.
 */
export function chromagram(samples: Float32Array, sampleRate: number, maxFrames = 160): number[] {
  return runAll(chromagramSteps(samples, sampleRate, maxFrames));
}

/** `chromagram`, one FFT frame per step. */
export function* chromagramSteps(samples: Float32Array, sampleRate: number, maxFrames = 160): Generator<void, number[]> {
  const chroma = new Array<number>(12).fill(0);
  const frames = Math.floor(samples.length / FRAME);
  if (!frames) return chroma;
  const step = Math.max(1, Math.floor(frames / maxFrames));
  const window = new Float64Array(FRAME);
  for (let i = 0; i < FRAME; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1));
  const lo = Math.max(1, Math.floor((LOW_HZ * FRAME) / sampleRate));
  const hi = Math.min(FRAME / 2 - 1, Math.ceil((HIGH_HZ * FRAME) / sampleRate));
  const pcOf = new Int8Array(FRAME / 2);
  for (let k = lo; k <= hi; k++) {
    const midi = 69 + 12 * Math.log2((k * sampleRate) / FRAME / 440);
    pcOf[k] = ((Math.round(midi) % 12) + 12) % 12;
  }
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  const frameChroma = new Array<number>(12);
  for (let f = 0; f < frames; f += step) {
    const start = f * FRAME;
    for (let i = 0; i < FRAME; i++) {
      re[i] = samples[start + i] * window[i];
      im[i] = 0;
    }
    fft(re, im);
    frameChroma.fill(0);
    for (let k = lo; k <= hi; k++) frameChroma[pcOf[k]] += Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    const total = frameChroma.reduce((s, x) => s + x, 0);
    if (total > 1e-9) for (let p = 0; p < 12; p++) chroma[p] += frameChroma[p] / total;
    yield;
  }
  return chroma;
}

/** Mono, downsampled to about 11 kHz by averaging (enough below 2.1 kHz, and 4× less work). */
export function monoDownsampled(buffer: KeyBuffer): { samples: Float32Array; sampleRate: number } {
  return runAll(monoSteps(buffer));
}

type KeyBuffer = Pick<AudioBuffer, 'numberOfChannels' | 'getChannelData' | 'sampleRate' | 'length'>;

const MONO_STEP = 1 << 14;

/** `monoDownsampled`, a few thousand output samples per step. */
export function* monoSteps(buffer: KeyBuffer): Generator<void, { samples: Float32Array; sampleRate: number }> {
  const factor = Math.max(1, Math.floor(buffer.sampleRate / 11025));
  const out = new Float32Array(Math.floor(buffer.length / factor));
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const scale = 1 / (factor * channels.length);
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    const base = i * factor;
    for (const data of channels) for (let j = 0; j < factor; j++) sum += data[base + j];
    out[i] = sum * scale;
    if (i % MONO_STEP === MONO_STEP - 1) yield;
  }
  return { samples: out, sampleRate: buffer.sampleRate / factor };
}

/**
 * A track's key as a Camelot code ("8A"), or null when there's no clear tonal content.
 * Runs a few ms at a time so the playing deck never misses its audio.
 */
export async function analyseKey(buffer: AudioBuffer): Promise<string | null> {
  try {
    const key = await runSliced(keySteps(buffer));
    // A weak fit (drum tools, noise) says nothing useful.
    return key && key.score >= 0.5 ? camelot(key) : null;
  } catch {
    return null;
  }
}
