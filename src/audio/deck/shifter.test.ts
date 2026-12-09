import { describe, expect, it } from 'vitest';
import { bestMatch } from './shifter';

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
