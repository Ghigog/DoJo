import { describe, expect, it } from 'vitest';
import { computePeaks } from './peaks';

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
