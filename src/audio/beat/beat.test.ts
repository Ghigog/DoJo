import { describe, expect, it } from 'vitest';
import { rawSyncPercent, syncTempoPercent } from './beat';

describe('syncTempoPercent', () => {
  it('slows a 124 BPM deck to a 120 BPM deck at 0%', () => {
    expect(syncTempoPercent(124, 120, 0)).toBeCloseTo(-3.23, 2);
  });
  it('accounts for the other deck tempo', () => {
    expect(syncTempoPercent(120, 120, 5)).toBeCloseTo(5, 5);
  });
  it('clamps to ±8%', () => {
    expect(syncTempoPercent(100, 130, 0)).toBe(8);
    expect(syncTempoPercent(130, 100, 0)).toBe(-8);
    expect(rawSyncPercent(100, 130, 0)).toBeCloseTo(30, 5);
  });
});
