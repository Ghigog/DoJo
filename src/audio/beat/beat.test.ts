import { describe, expect, it } from 'vitest';
import { beatPhase, firstBeat, nearestBeat, soundStart, preciseBpm, rawSyncPercent, syncTempoPercent } from './beat';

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

const runGen = (gen: Generator<void, number>) => {
  for (;;) {
    const step = gen.next();
    if (step.done) return step.value;
  }
};

describe('soundStart', () => {
  const RATE = 8000;
  /** Silence (with faint hiss) until `start`, then a 220 Hz tone. */
  function track(start: number, seconds: number, hiss = 1e-4) {
    const ch = new Float32Array(seconds * RATE);
    for (let i = 0; i < ch.length; i++) {
      ch[i] = hiss * Math.sin(i * 12.9898) + (i >= start * RATE ? 0.5 * Math.sin((2 * Math.PI * 220 * i) / RATE) : 0);
    }
    return ch;
  }

  it('skips the silence and hiss before the music', () => {
    expect(runGen(soundStart([track(1.35, 20)], RATE))).toBeCloseTo(1.35, 1);
  });
  it('is 0:00 for a track that starts at once', () => {
    expect(runGen(soundStart([track(0, 20)], RATE))).toBe(0);
  });
  it('hears music on either channel', () => {
    expect(runGen(soundStart([new Float32Array(20 * RATE), track(2, 20)], RATE))).toBeCloseTo(2, 1);
  });
  it('is 0:00 for a silent track', () => {
    expect(runGen(soundStart([new Float32Array(RATE)], RATE))).toBe(0);
  });
});

describe('firstBeat', () => {
  it('puts beat 1 on the beat where the music starts, not in the silence before it', () => {
    // 100 BPM, beats at 0.2 + 0.6n; the music starts at 1.41 s.
    expect(firstBeat(0.2, 100, 1.41)).toBeCloseTo(1.4);
  });
  it('takes the nearest beat when the music starts a little early (a pickup)', () => {
    expect(firstBeat(0.2, 100, 1.25)).toBeCloseTo(1.4);
    expect(firstBeat(0.2, 100, 0.85)).toBeCloseTo(0.8);
  });
  it('counts a beat a few ms before 0:00 as 0:00, not a beat in', () => {
    // A phase just under one beat is a beat at -2.5 ms: the track starts on the beat.
    expect(firstBeat(0.5975, 100, 0)).toBe(0);
  });
  it('never puts the first beat before 0:00', () => {
    expect(firstBeat(0.5, 100, 0)).toBeCloseTo(0.5);
  });
});
