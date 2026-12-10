import { describe, expect, it } from 'vitest';
import { bestMatch, createHeardClock } from './shifter';

describe('bestMatch', () => {
  it('finds where the track lines up in soundtouch output', () => {
    let seed = 7;
    const track = Float32Array.from({ length: 6000 }, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32 - 0.5;
    });
    // Output that starts 300 frames before track frame 2000 (interleaved stereo).
    const frames = 3000;
    const probe = new Float32Array(frames * 2);
    for (let i = 0; i < frames; i++) probe[i * 2] = probe[i * 2 + 1] = track[1700 + i];
    expect(bestMatch(probe, frames, track.subarray(2000, 2512), 2000)).toBe(300);
  });
});

describe('createHeardClock', () => {
  it('places each block in the track by when it plays and the tempo it was made at', () => {
    const c = createHeardClock(48000);
    expect(c.at(1)).toBeNull();
    c.seek(10);
    c.block(2, 4800, 1); // 0.1 s of output from 10 s, heard from t = 2
    expect(c.at(2)).toBe(10);
    expect(c.at(2.05)).toBeCloseTo(10.05, 9);
    c.block(2.1, 4800, 1.1); // the next block starts where that one ended
    expect(c.at(2.1)).toBeCloseTo(10.1, 9);
    expect(c.at(2.2)).toBeCloseTo(10.21, 9);
    // Blocks are made ahead: before the newest one plays, the clock runs back from it.
    expect(c.at(2.08)).toBeCloseTo(10.078, 9);
    c.stop();
    expect(c.at(3)).toBeNull();
  });
});
