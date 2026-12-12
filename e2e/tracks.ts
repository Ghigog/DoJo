/**
 * Test tracks for the end-to-end suite: plain techno loops with a known tempo and beat grid, written as
 * 16-bit mono WAVs in memory. The first kick is at 0:00 (beat 1 of bar 1 and of the first 8-bar section),
 * then a kick on every beat, an open hat between beats, a chord stab on beats 2 and 4 and a crash on every
 * section start, so the Lows, Mids and Highs each carry part of the sound.
 */

export interface TestTrack {
  name: string;
  bpm: number;
  seconds: number;
  wav: Buffer;
}

const RATE = 22050;

/** Deterministic noise, so every run decodes the same audio. */
function noise(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) / 0xffffffff) * 2 - 1;
  };
}

export function makeTrack(name: string, bpm: number, seconds: number, chordHz: number[]): TestTrack {
  const n = Math.floor(seconds * RATE);
  const out = new Float32Array(n);
  const beat = 60 / bpm;
  const rnd = noise(bpm * 1000);
  const beats = Math.floor(seconds / beat);
  // A soft pad under it all (Mids), so the room is never silent between kicks.
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    let v = 0;
    for (const hz of chordHz) v += Math.sin(2 * Math.PI * hz * 2 * t);
    out[i] += (0.035 * v) / chordHz.length;
  }
  for (let b = 0; b < beats; b++) {
    const start = Math.round(b * beat * RATE);
    // Kick: a falling sine, 110 → 45 Hz, with a short click.
    for (let i = 0; i < 0.3 * RATE && start + i < n; i++) {
      const t = i / RATE;
      const f = 45 + 65 * Math.exp(-t * 30);
      const phase = 2 * Math.PI * (45 * t + (65 / 30) * (1 - Math.exp(-t * 30)));
      out[start + i] += 0.75 * Math.sin(phase) * Math.exp(-t * 9) + (i < 40 ? 0.15 * (1 - i / 40) : 0);
      void f;
    }
    // Open hat halfway between beats: high, quiet noise.
    const hat = Math.round((b + 0.5) * beat * RATE);
    let prev = 0;
    for (let i = 0; i < 0.06 * RATE && hat + i < n; i++) {
      const w = rnd();
      const hp = w - prev; // a crude high-pass
      prev = w;
      out[hat + i] += 0.12 * hp * Math.exp(-(i / RATE) * 50);
    }
    // Chord stab on beats 2 and 4.
    if (b % 2 === 1) {
      for (let i = 0; i < 0.18 * RATE && start + i < n; i++) {
        const t = i / RATE;
        let v = 0;
        for (const hz of chordHz) v += Math.sin(2 * Math.PI * hz * t) + 0.3 * Math.sin(4 * Math.PI * hz * t);
        out[start + i] += (0.09 * v * Math.exp(-t * 14)) / chordHz.length * 3;
      }
    }
    // Crash on each 8-bar section's first beat.
    if (b % 32 === 0) {
      let p = 0;
      for (let i = 0; i < 1.2 * RATE && start + i < n; i++) {
        const w = rnd();
        out[start + i] += 0.08 * (w - p) * Math.exp(-(i / RATE) * 3);
        p = w;
      }
    }
  }
  return { name, bpm, seconds, wav: toWav(out) };
}

function toWav(samples: Float32Array): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    data.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVE', 8);
  head.write('fmt ', 12);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** Deck A's track and deck B's: 120 and 123 BPM, so matching them by hand is a 2.4% slider move. */
export const TRACK_A = makeTrack('Test A 120.wav', 120, 240, [220, 277.2, 329.6]);
export const TRACK_B = makeTrack('Test B 123.wav', 123, 240, [246.9, 293.7, 370]);
/** The same tempo as deck A's, for tricks that only need the decks synced. */
export const TRACK_A2 = makeTrack('Test C 120.wav', 120, 240, [196, 246.9, 293.7]);
