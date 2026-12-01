import { describe, expect, it } from 'vitest';
import { createWheelAccumulator } from './wheel';

describe('wheel accumulator', () => {
  it('counts 100 pixels as one notch, up positive', () => {
    const w = createWheelAccumulator();
    expect(w.add({ deltaY: -100, deltaMode: 0 })).toBe(1);
    expect(w.add({ deltaY: 100, deltaMode: 0 })).toBe(-1);
  });
  it('counts 3 lines as one notch', () => {
    const w = createWheelAccumulator();
    expect(w.add({ deltaY: -3, deltaMode: 1 })).toBe(1);
    expect(w.add({ deltaY: -1, deltaMode: 1 })).toBe(0);
  });
  it('counts a page as one notch', () => {
    const w = createWheelAccumulator();
    expect(w.add({ deltaY: -1, deltaMode: 2 })).toBe(1);
    expect(w.add({ deltaY: 2, deltaMode: 2 })).toBe(-2);
  });
  it('carries trackpad remainders over', () => {
    const w = createWheelAccumulator();
    const total = Array.from({ length: 10 }, () => w.add({ deltaY: -30, deltaMode: 0 }));
    expect(total.reduce((a, b) => a + b, 0)).toBe(3);
    expect(total.filter((n) => n !== 0)).toHaveLength(3);
  });
});
