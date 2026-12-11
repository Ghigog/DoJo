import { describe, expect, it } from 'vitest';
import { PHRASE_BEATS } from '../../game/tricks/signals';
import { ease, isBarStart, isOnBeat, isSectionStart, mixView, offBeat, peakIn, viewFor, zoomHalfSpan, zoomWindow } from './zoom';

const grid = { bpm: 120, offset: 0.2 }; // a beat every 0.5 s from 0.2 s

describe('offBeat / isOnBeat', () => {
  it('measures the distance to the nearest beat in beats', () => {
    expect(offBeat(0.2, grid)).toBeCloseTo(0);
    expect(offBeat(0.45, grid)).toBeCloseTo(0.5);
    expect(offBeat(10.25, grid)).toBeCloseTo(0.1);
  });
  it('counts within an eighth of a beat as on it, like the trick engine', () => {
    expect(isOnBeat(10.2 + 0.06, grid)).toBe(true); // 0.12 beats
    expect(isOnBeat(10.2 - 0.06, grid)).toBe(true);
    expect(isOnBeat(10.2 + 0.07, grid)).toBe(false); // 0.14 beats
  });
  it('is never on a beat without a grid', () => {
    expect(isOnBeat(1, null)).toBe(false);
    expect(isOnBeat(1, { bpm: 0, offset: 0 })).toBe(false);
  });
});

describe('zoomWindow', () => {
  it('shows the whole track at 0 and two beats either side of the playhead at 1', () => {
    expect(zoomWindow(60, 180, zoomHalfSpan(grid), 0)).toEqual([0, 180]);
    expect(zoomWindow(60, 180, zoomHalfSpan(grid), 1)).toEqual([59, 61]);
  });
  it('falls back to a second either side without a BPM', () => {
    expect(zoomHalfSpan(null)).toBe(1);
  });
  it('moves the edges smoothly in between', () => {
    const [from, to] = zoomWindow(60, 180, 1, 0.5);
    expect(from).toBeCloseTo(29.5);
    expect(to).toBeCloseTo(120.5);
  });
});

describe('viewFor', () => {
  // grid: 120 BPM, half a second a beat
  it('shows the whole track paused, 8 beats either side playing and 2 scratching', () => {
    expect(viewFor(grid, false, false).amount).toBe(0);
    expect(viewFor(grid, true, false)).toEqual({ amount: 1, half: 4 });
    expect(viewFor(grid, true, true)).toEqual({ amount: 1, half: 1 });
    expect(viewFor(grid, false, true)).toEqual({ amount: 1, half: 1 });
  });
  it('falls back to seconds without a BPM', () => {
    expect(viewFor(null, true, false).half).toBe(4);
    expect(viewFor(null, true, true).half).toBe(1);
  });
});

describe('mixView', () => {
  it('runs from one view to the other, the span on a log scale', () => {
    const a = { amount: 1, half: 4 };
    const b = { amount: 1, half: 1 };
    expect(mixView(a, b, 0)).toEqual(a);
    expect(mixView(a, b, 1).half).toBeCloseTo(1);
    expect(mixView(a, b, 0.5).half).toBeCloseTo(2);
    expect(mixView({ amount: 0, half: 4 }, a, 0.5).amount).toBe(0.5);
  });
});

describe('ease', () => {
  it('runs 0 to 1, clamped', () => {
    expect(ease(-1)).toBe(0);
    expect(ease(0.5)).toBeCloseTo(0.5);
    expect(ease(2)).toBe(1);
  });
});

describe('peakIn', () => {
  const peaks = Float32Array.from([0.1, 0.9, 0.2, 0.4]); // 4 buckets over 2 s
  it('finds the loudest bucket in a stretch of seconds', () => {
    expect(peakIn(peaks, 2, 0, 0.5)).toBeCloseTo(0.1);
    expect(peakIn(peaks, 2, 0.4, 1.2)).toBeCloseTo(0.9);
    expect(peakIn(peaks, 2, 1.5, 2)).toBeCloseTo(0.4);
  });
  it('is silent outside the track', () => {
    expect(peakIn(peaks, 2, -1, 0)).toBe(0);
    expect(peakIn(peaks, 2, 2, 3)).toBe(0);
  });
});

describe('isSectionStart', () => {
  it('marks every 32nd beat from the first beat, back into the intro too', () => {
    expect([0, 32, 64, -32].map(isSectionStart)).toEqual([true, true, true, true]);
    expect([1, 4, 16, 31, 33, -1, -16].map(isSectionStart)).toEqual([false, false, false, false, false, false, false]);
  });

  it('agrees with the phrase the trick engine counts', () => {
    expect(PHRASE_BEATS).toBe(32);
    expect(isSectionStart(0.5)).toBe(false);
  });
});

describe('isBarStart', () => {
  it('marks every 4th beat from the first beat, section starts included', () => {
    expect([0, 4, 8, 32, -4].map(isBarStart)).toEqual([true, true, true, true, true]);
    expect([1, 2, 3, 5, -1, 0.5].map(isBarStart)).toEqual([false, false, false, false, false, false]);
  });
});
