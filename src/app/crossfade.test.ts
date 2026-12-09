import { describe, expect, it } from 'vitest';
import { MAX_LEVEL, crossfadeSpeed, crossfadeStep, tapLevel } from './crossfade';

describe('crossfadeSpeed', () => {
  it('one tap crosses the travel in about 16 s', () => {
    expect(2 / crossfadeSpeed(1)).toBeCloseTo(16);
  });

  it('each tap doubles the speed up to 2 units per second, either way', () => {
    expect(crossfadeSpeed(2)).toBeCloseTo(2 * crossfadeSpeed(1));
    expect(crossfadeSpeed(-3)).toBeCloseTo(4 * crossfadeSpeed(1));
    expect(crossfadeSpeed(MAX_LEVEL)).toBe(2);
    expect(crossfadeSpeed(MAX_LEVEL + 3)).toBe(2);
    expect(crossfadeSpeed(0)).toBe(0);
  });
});

describe('tapLevel', () => {
  it('speeds up the same way, slows to a stop and reverses the other way', () => {
    expect(tapLevel(2, 1)).toBe(3);
    expect(tapLevel(2, -1)).toBe(1);
    expect(tapLevel(1, -1)).toBe(0);
    expect(tapLevel(0, -1)).toBe(-1);
    expect(tapLevel(MAX_LEVEL, 1)).toBe(MAX_LEVEL);
    expect(tapLevel(-MAX_LEVEL, -1)).toBe(-MAX_LEVEL);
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
