import { describe, expect, it } from 'vitest';
import { crossfadeSpeed, crossfadeStep } from './crossfade';

describe('crossfadeSpeed', () => {
  it('starts slow enough that a tap crosses the travel in about 8 s', () => {
    expect(2 / crossfadeSpeed(0)).toBeCloseTo(8);
  });

  it('eases up to the cap of 2 units per second and stays there', () => {
    expect(crossfadeSpeed(750)).toBeGreaterThan(crossfadeSpeed(0));
    expect(crossfadeSpeed(1500)).toBe(2);
    expect(crossfadeSpeed(9000)).toBe(2);
  });
});

describe('crossfadeStep', () => {
  it('moves toward B for +1 and toward A for -1', () => {
    expect(crossfadeStep(0, 1, 1, 100)).toBeCloseTo(0.1);
    expect(crossfadeStep(0, -1, 1, 100)).toBeCloseTo(-0.1);
  });

  it('moves further at a higher speed', () => {
    expect(crossfadeStep(0, 1, 2, 250)).toBeGreaterThan(crossfadeStep(0, 1, 0.25, 250));
  });

  it('clamps to [-1, 1]', () => {
    expect(crossfadeStep(0.95, 1, 2, 1000)).toBe(1);
    expect(crossfadeStep(-0.95, -1, 2, 1000)).toBe(-1);
  });

  it('stays put with zero direction', () => {
    expect(crossfadeStep(0.3, 0, 2, 500)).toBe(0.3);
  });
});
