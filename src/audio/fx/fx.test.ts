import { describe, expect, it } from 'vitest';
import { createDeckFx } from './fx';

/** Enough of an AudioContext to wire the graph and read gains back. */
function fakeCtx() {
  const param = (value = 0) => ({ value, setValueAtTime() {}, connect() {} });
  const node = <T extends object>(extra: T = {} as T) => {
    const n = {
      outs: new Set<unknown>(),
      connect(to: unknown) {
        n.outs.add(to);
        return to;
      },
      disconnect(to?: unknown) {
        if (to === undefined) n.outs.clear();
        else n.outs.delete(to);
      },
      ...extra,
    };
    return n;
  };
  const gains: (ReturnType<typeof node> & { gain: { value: number } })[] = [];
  const ctx = {
    currentTime: 0,
    sampleRate: 48000,
    createGain: () => {
      const g = node({ gain: param(1) });
      gains.push(g);
      return g;
    },
    createBiquadFilter: () => node({ type: '', frequency: param(), Q: param(), gain: param() }),
    createDelay: () => node({ delayTime: param() }),
    createConvolver: () => node({ buffer: null }),
    createOscillator: () => node({ type: '', frequency: param(), start() {}, stop() {} }),
    createBuffer: (channels: number, length: number) => ({
      getChannelData: () => new Float32Array(length),
      numberOfChannels: channels,
    }),
  } as unknown as AudioContext;
  return { ctx, gains };
}

describe('createDeckFx', () => {
  it('passes the clean track straight through until an effect is picked', () => {
    const { ctx, gains } = fakeCtx();
    const out = { connect() {} } as unknown as AudioNode;
    const fx = createDeckFx(ctx, out);
    const [, dry, wet] = gains;
    expect(dry.gain.value).toBe(1);
    expect(wet.gain.value).toBe(0);
    expect(fx.getState()).toEqual({ effect: null, x: 0.5, y: 0.5, wet: 1, bypass: false });
  });

  it('blends the effect by Wet, and Bypass goes back to clean', () => {
    const { ctx, gains } = fakeCtx();
    const fx = createDeckFx(ctx, { connect() {} } as unknown as AudioNode);
    const [input, dry, wet] = gains;
    fx.select('echo');
    expect(input.outs.size).toBe(2); // dry and the echo
    expect(dry.gain.value).toBe(0);
    expect(wet.gain.value).toBe(1);
    fx.setWet(0.25);
    expect(dry.gain.value).toBe(0.75);
    expect(wet.gain.value).toBe(0.25);
    fx.setBypass(true);
    expect(dry.gain.value).toBe(1);
    expect(wet.gain.value).toBe(0);
    expect(fx.getState()).toMatchObject({ effect: 'echo', wet: 0.25, bypass: true });
  });

  it('swaps one effect for the next and turns off with null', () => {
    const { ctx, gains } = fakeCtx();
    const fx = createDeckFx(ctx, { connect() {} } as unknown as AudioNode);
    const input = gains[0];
    for (const id of ['filter', 'delay', 'reverb', 'flanger', 'phaser'] as const) {
      fx.select(id);
      expect(input.outs.size).toBe(2);
    }
    fx.select(null);
    expect(input.outs.size).toBe(1);
    expect(gains[2].gain.value).toBe(0);
  });

  it('keeps X and Y in 0..1', () => {
    const { ctx } = fakeCtx();
    const fx = createDeckFx(ctx, { connect() {} } as unknown as AudioNode);
    fx.setXY(2, -1);
    expect(fx.getState()).toMatchObject({ x: 1, y: 0 });
    fx.setXY(NaN, 0.3);
    expect(fx.getState()).toMatchObject({ x: 0.5, y: 0.3 });
  });
});
