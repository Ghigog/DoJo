import { describe, expect, it } from 'vitest';
import { angleDelta, angleFor, pointerAngle, secondsForDegrees, secondsForNotches } from './angle';

describe('disc angle maths', () => {
  it('turns one revolution per 1.8s', () => {
    expect(angleFor(1.8)).toBeCloseTo(360);
    expect(angleFor(0.9)).toBeCloseTo(180);
    expect(angleFor(0)).toBe(0);
  });
  it('maps one notch to 30 degrees, 0.15s', () => {
    expect(secondsForNotches(1)).toBeCloseTo(0.15);
    expect(secondsForNotches(-2)).toBeCloseTo(-0.3);
    expect(angleFor(secondsForNotches(1))).toBeCloseTo(30);
  });
  it('measures hand turns clockwise, wrapping the seam', () => {
    expect(pointerAngle(100, 200, 100, 100)).toBeCloseTo(90);
    expect(angleDelta(170, -170)).toBeCloseTo(20);
    expect(angleDelta(-170, 170)).toBeCloseTo(-20);
    expect(secondsForDegrees(90)).toBeCloseTo(0.45);
  });
});
