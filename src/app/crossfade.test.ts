import { describe, expect, it } from 'vitest';
import { crossfadeStep } from './crossfade';

describe('crossfadeStep', () => {
  it('moves toward B for +1 and toward A for -1', () => {
    expect(crossfadeStep(0, 1, 0, 100)).toBeGreaterThan(0);
    expect(crossfadeStep(0, -1, 0, 100)).toBeLessThan(0);
  });

  it('goes further in the second second of a hold than the first', () => {
    const first = crossfadeStep(0, 1, 0, 1000);
    const second = crossfadeStep(0, 1, 1000, 1000);
    expect(first).toBeGreaterThan(0);
    expect(second).toBeGreaterThan(first);
  });

  it('caps the speed at about 2 per second', () => {
    expect(crossfadeStep(-1, 1, 5000, 250)).toBeCloseTo(-0.5);
    expect(crossfadeStep(-1, 1, 1500, 250)).toBeCloseTo(-0.5);
  });

  it('clamps to [-1, 1]', () => {
    expect(crossfadeStep(0.95, 1, 5000, 1000)).toBe(1);
    expect(crossfadeStep(-0.95, -1, 5000, 1000)).toBe(-1);
  });

  it('stays put with zero direction', () => {
    expect(crossfadeStep(0.3, 0, 2000, 500)).toBe(0.3);
  });
});
