import { describe, expect, it } from 'vitest';
import { createWheelAccumulator, wheelDelta, wheelDirection } from './wheel';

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

describe('custom pixels per notch', () => {
  it('uses it for pixels only', () => {
    const w = createWheelAccumulator(40);
    expect(w.add({ deltaY: -40, deltaMode: 0 })).toBe(1);
    expect(w.add({ deltaY: -3, deltaMode: 1 })).toBe(1);
    expect(w.add({ deltaY: -1, deltaMode: 2 })).toBe(1);
  });
});

describe('wheelDirection', () => {
  it('lets the inverted flag win over the platform', () => {
    expect(wheelDirection({ invertedFromDevice: true, isMac: false })).toBe(-1);
    expect(wheelDirection({ invertedFromDevice: false, isMac: true })).toBe(1);
  });
  it('assumes natural scrolling on a Mac', () => {
    expect(wheelDirection({ isMac: true })).toBe(-1);
  });
  it('assumes a classic wheel elsewhere', () => {
    expect(wheelDirection({ isMac: false })).toBe(1);
  });
});

describe('wheelDelta', () => {
  const base = { deltaX: 0, deltaY: 0, shiftKey: false, direction: 1 as const, horizontal: true };

  it('reads up/down on any control', () => {
    expect(wheelDelta({ ...base, deltaY: 40 })).toBe(40);
    expect(wheelDelta({ ...base, deltaY: 40, horizontal: false })).toBe(40);
    expect(wheelDelta({ ...base, deltaY: 40, direction: -1 })).toBe(-40);
  });

  it('turns a sideways swipe right into a raise on a horizontal control', () => {
    // Classic scrolling: fingers right give a positive deltaX.
    expect(wheelDelta({ ...base, deltaX: 30, deltaY: 2 })).toBe(-30);
    // Natural scrolling: fingers right give a negative deltaX.
    expect(wheelDelta({ ...base, deltaX: -30, deltaY: 2, direction: -1 })).toBe(-30);
  });

  it('ignores sideways swipes on a vertical control', () => {
    expect(wheelDelta({ ...base, deltaX: 30, horizontal: false })).toBe(0);
  });

  it('keeps Shift+wheel (sent as deltaX) reading as up/down', () => {
    expect(wheelDelta({ ...base, deltaX: 40, shiftKey: true })).toBe(40);
    expect(wheelDelta({ ...base, deltaX: 40, shiftKey: true, horizontal: false })).toBe(40);
  });
});
