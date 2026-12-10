import { describe, expect, it } from 'vitest';
import { createMomentumFilter, GESTURE_GAP_MS } from './momentum';

const feed = (sizes: number[], step = 16, start = 0) => {
  const f = createMomentumFilter();
  return { f, out: sizes.map((s, i) => f.isMomentum(s, start + i * step)) };
};

describe('momentum filter', () => {
  it('lets a moving hand through, however it varies', () => {
    expect(feed([4, 9, 14, 12, 15, 8, 11, 6, 10]).out.every((m) => !m)).toBe(true);
  });

  it('lets a steady mouse wheel through', () => {
    expect(feed([100, 100, 100, 100, 100, 100], 40).out.every((m) => !m)).toBe(true);
  });

  it('catches the coast after the fingers lift, to its end', () => {
    const { out } = feed([10, 14, 18, 16, 13, 10, 8, 6, 4, 3, 2, 1, 1, 1]);
    expect(out.slice(0, 5).every((m) => !m)).toBe(true);
    expect(out.slice(5).every((m) => m)).toBe(true);
  });

  it('treats a new push or a pause as a new gesture', () => {
    const { f } = feed([18, 16, 13, 10, 8]);
    expect(f.isMomentum(6, 5 * 16)).toBe(true);
    expect(f.isMomentum(12, 6 * 16)).toBe(false); // pushing again
    const g = feed([18, 16, 13, 10, 8]).f;
    expect(g.isMomentum(6, 4 * 16 + GESTURE_GAP_MS + 1)).toBe(false);
  });

  it('works the same scrolling backwards', () => {
    expect(feed([-18, -16, -13, -10, -8]).out.at(-1)).toBe(true);
  });
});
