import { describe, expect, it } from 'vitest';
import { washSpan, washStart } from './signals';

/** A knob turned from `from` to `to` over `secs`, read 30 times a second, moving in its 0.01 steps. */
function turn(from: number, to: number, secs: number, restBefore = 2, restAfter = 2) {
  const out: { t: number; v: number }[] = [];
  const total = restBefore + secs + restAfter;
  for (let t = 0; t <= total; t += 1 / 30) {
    const f = Math.min(1, Math.max(0, (t - restBefore) / secs));
    out.push({ t, v: Math.round((from + (to - from) * f) * 100) / 100 });
  }
  return out;
}

describe('wash span', () => {
  it('reads a slow turn whole, though the knob holds each 0.01 step for several samples', () => {
    // 18 s from Flat to the bottom: the knob moves a step every ~0.18 s.
    const span = washSpan(turn(0, -1, 18), 0.5)!;
    expect(Math.abs(span.from - 2)).toBeLessThan(0.2);
    expect(span.to - span.from).toBeGreaterThan(17.8);
  });

  it('reads a one-tap key glide (8 s) whole', () => {
    const span = washSpan(turn(0, -1, 8), 0.5)!;
    expect(span.to - span.from).toBeGreaterThan(7.8);
  });

  it('starts where the knob left its rest, not before', () => {
    const samples = turn(0, -1, 4, 10);
    expect(washStart(samples)).toBeCloseTo(10, 1);
  });
});
