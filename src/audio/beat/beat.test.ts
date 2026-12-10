import { describe, expect, it } from 'vitest';
import { beatPhase, nearestBeat, preciseBpm, rawSyncPercent, syncTempoPercent } from './beat';

describe('syncTempoPercent', () => {
  it('slows a 124 BPM deck to a 120 BPM deck at 0%', () => {
    expect(syncTempoPercent(124, 120, 0)).toBeCloseTo(-3.23, 2);
  });
  it('syncs within the wider range', () => {
    expect(syncTempoPercent(100, 115, 0)).toBeCloseTo(15, 5);
  });
  it('accounts for the other deck tempo', () => {
    expect(syncTempoPercent(120, 120, 5)).toBeCloseTo(5, 5);
  });
  it('clamps to ±20%', () => {
    expect(syncTempoPercent(100, 130, 0)).toBe(20);
    expect(syncTempoPercent(130, 100, 0)).toBe(-20);
    expect(rawSyncPercent(100, 130, 0)).toBeCloseTo(30, 5);
  });
});

describe('nearestBeat', () => {
  const grid = { bpm: 120, offset: 0.1 }; // a beat every 0.5 s from 0.1 s
  it('snaps to the nearest beat either side', () => {
    expect(nearestBeat(2.3, grid)).toBeCloseTo(2.1);
    expect(nearestBeat(2.4, grid)).toBeCloseTo(2.6);
  });
  it('never goes before 0:00 or past the end', () => {
    expect(nearestBeat(0, { bpm: 120, offset: 0.4 })).toBeCloseTo(0.4);
    expect(nearestBeat(9.95, grid, 10)).toBeCloseTo(9.6);
  });
});

describe('preciseBpm', () => {
  it("keeps the detector's unrounded tempo", () => {
    expect(preciseBpm({ bpm: 128, tempo: 127.5996 })).toBe(127.6);
  });
  it('snaps a tempo within 0.02 to the whole BPM', () => {
    expect(preciseBpm({ bpm: 128, tempo: 127.9992 })).toBe(128);
  });
  it('falls back to the rounded BPM without a usable tempo', () => {
    expect(preciseBpm({ bpm: 128 })).toBe(128);
    expect(preciseBpm({ bpm: 128, tempo: Number.NaN })).toBe(128);
    expect(preciseBpm({ bpm: 128, tempo: 64 })).toBe(128);
  });
});

describe('beatPhase', () => {
  const RATE = 4000;
  /** Low thumps on every beat from `first`, plus quieter off-beat ones. */
  function bass(bpm: number, first: number, seconds: number) {
    const out = new Float32Array(seconds * RATE);
    const period = 60 / bpm;
    for (let t = first; t < seconds - 0.2; t += period) {
      for (const [at, amp] of [[t, 1], [t + period / 2, 0.3]] as const) {
        const s0 = Math.round(at * RATE);
        for (let i = 0; i < 0.1 * RATE; i++) out[s0 + i] += amp * Math.sin((2 * Math.PI * 60 * i) / RATE) * Math.exp(-i / RATE * 20);
      }
    }
    return out;
  }
  const run = (gen: Generator<void, number>) => {
    for (;;) {
      const step = gen.next();
      if (step.done) return step.value;
    }
  };

  it('finds the first beat of a steady track to within 10 ms', () => {
    expect(Math.abs(run(beatPhase(bass(127.6, 0.3, 60), RATE, 127.6)) - 0.3)).toBeLessThan(0.01);
  });

  it('folds a late first beat back into the first beat', () => {
    const period = 60 / 174;
    const found = run(beatPhase(bass(174, 1.2, 60), RATE, 174));
    expect(Math.abs(found - (1.2 % period))).toBeLessThan(0.01);
  });
});
