import { describe, expect, it } from 'vitest';
import { computePeaks, computePeaksSliced } from './peaks';

describe('computePeaks', () => {
  it('takes the max absolute value per bucket', () => {
    const peaks = computePeaks([new Float32Array([0, 0.5, -1, 0.25])], 2);
    expect(Array.from(peaks)).toEqual([0.5, 1]);
  });

  it('merges channels', () => {
    const peaks = computePeaks([new Float32Array([0.1, 0.2]), new Float32Array([-0.9, 0])], 2);
    expect(peaks[0]).toBeCloseTo(0.9);
    expect(peaks[1]).toBeCloseTo(0.2);
  });

  it('returns zeros for empty input', () => {
    expect(Array.from(computePeaks([], 3))).toEqual([0, 0, 0]);
  });
});

describe('computePeaksSliced', () => {
  /** The original one-pass definition: sample i goes to bucket floor(i * n / length). */
  function reference(channels: Float32Array[], n: number): Float32Array {
    const peaks = new Float32Array(n);
    const length = channels.reduce((m, c) => Math.max(m, c.length), 0);
    for (const c of channels)
      for (let i = 0; i < c.length; i++) {
        const b = Math.min(n - 1, Math.floor((i * n) / length));
        peaks[b] = Math.max(peaks[b], Math.abs(c[i]));
      }
    return peaks;
  }

  it('matches the one-pass definition, uneven buckets and channels included', async () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const channels = [Float32Array.from({ length: 10007 }, rand), Float32Array.from({ length: 9001 }, rand)];
    for (const n of [1, 7, 1200]) {
      expect(Array.from(await computePeaksSliced(channels, n))).toEqual(Array.from(reference(channels, n)));
    }
  });
});
