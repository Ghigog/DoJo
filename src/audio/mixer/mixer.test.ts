import { describe, expect, it } from 'vitest';
import { crossfadeGains, eqValueToDb } from './curves';
import { createMixer } from './mixer';

describe('crossfadeGains', () => {
  it('is A only, equal-power centre, B only', () => {
    expect(crossfadeGains(-1)).toEqual({ a: 1, b: 0 });
    const c = crossfadeGains(0);
    expect(c.a).toBeCloseTo(0.707, 3);
    expect(c.b).toBeCloseTo(0.707, 3);
    const r = crossfadeGains(1);
    expect(r.a).toBeCloseTo(0, 10);
    expect(r.b).toBe(1);
  });
});

describe('eqValueToDb', () => {
  it('maps -1/0/+1 to -40/0/+6 dB', () => {
    expect(eqValueToDb(-1)).toBe(-40);
    expect(eqValueToDb(0)).toBe(0);
    expect(eqValueToDb(1)).toBe(6);
  });
});

function fakeCtx() {
  const filters: { type: string; frequency: { value: number }; gain: { value: number } }[] = [];
  const gains: { gain: { value: number } }[] = [];
  const node = () => ({ connect() {} });
  const ctx = {
    destination: {},
    createBiquadFilter: () => {
      const f = { ...node(), type: '', frequency: { value: 0 }, gain: { value: 0 } };
      filters.push(f);
      return f;
    },
    createGain: () => {
      const g = { ...node(), gain: { value: 1 } };
      gains.push(g);
      return g;
    },
    createAnalyser: () => ({
      ...node(),
      fftSize: 4,
      getFloatTimeDomainData: (a: Float32Array) => a.fill(0.5),
    }),
  } as unknown as AudioContext;
  return { ctx, filters, gains };
}

describe('createMixer', () => {
  it('sets only deck A low shelf for A low EQ', () => {
    const { ctx, filters } = fakeCtx();
    const m = createMixer(ctx);
    m.channel('A').setEq('low', -1);
    expect(filters.map((f) => f.type)).toEqual(['lowshelf', 'peaking', 'highshelf', 'lowshelf', 'peaking', 'highshelf']);
    expect(filters.map((f) => f.gain.value)).toEqual([-40, 0, 0, 0, 0, 0]);
    expect(filters.map((f) => f.frequency.value).slice(0, 3)).toEqual([250, 1000, 4000]);
  });

  it('sets only deck A channel gain for A volume 0', () => {
    const { ctx, gains } = fakeCtx();
    const m = createMixer(ctx);
    // gains: master, A volume, A fade, B volume, B fade
    m.channel('A').setVolume(0);
    expect(gains[1].gain.value).toBe(0);
    expect(gains[3].gain.value).toBe(1);
  });

  it('moves crossfade gains and reports RMS level', () => {
    const { ctx, gains } = fakeCtx();
    const m = createMixer(ctx);
    m.setCrossfader(1);
    expect(gains[2].gain.value).toBeCloseTo(0, 10);
    expect(gains[4].gain.value).toBe(1);
    expect(m.getLevel()).toBeCloseTo(0.5);
  });
});
