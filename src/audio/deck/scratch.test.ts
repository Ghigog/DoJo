import { describe, expect, it } from 'vitest';
import { grainFor, MAX_RATE, MIN_RATE } from './scratch';

describe('grainFor', () => {
  it('plays forward at the offset when moving forward', () => {
    const g = grainFor(10, 10.05, 0.05, 100)!;
    expect(g).toMatchObject({ reversed: false, offset: 10 });
    expect(g.rate).toBeCloseTo(1);
  });

  it('plays the reversed buffer from duration - from when moving back', () => {
    const g = grainFor(30, 29.9, 0.05, 100)!;
    expect(g.reversed).toBe(true);
    expect(g.offset).toBe(70);
    expect(g.rate).toBeCloseTo(2);
  });

  it('clamps the rate', () => {
    expect(grainFor(0, 100, 0.05, 200)!.rate).toBe(MAX_RATE);
    expect(grainFor(10, 10.0001, 0.05, 100)!.rate).toBe(MIN_RATE);
  });

  it('plays nothing when the record did not move', () => {
    expect(grainFor(5, 5, 0.05, 100)).toBeNull();
  });
});
