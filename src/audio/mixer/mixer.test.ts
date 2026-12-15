import { describe, expect, it } from 'vitest';
import { crossfadeGains, eqValueToDb } from './curves';
import { createMixer } from './mixer';
import { defaultOutputId, routeFor } from './route';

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
  const links: [unknown, unknown, number?][] = [];
  const node = () => {
    const n = {
      connect(to: unknown, _out?: number, input?: number) { links.push([n, to, input]); },
      disconnect() { for (let i = links.length - 1; i >= 0; i--) if (links[i][0] === n) links.splice(i, 1); },
    };
    return n;
  };
  const ctx = {
    destination: {},
    createBiquadFilter: () => {
      const f = Object.assign(node(), { type: '', frequency: { value: 0 }, gain: { value: 0 } });
      filters.push(f);
      return f;
    },
    createGain: () => {
      const g = Object.assign(node(), { gain: { value: 1 } });
      gains.push(g);
      return g;
    },
    createAnalyser: () => Object.assign(node(), {
      fftSize: 4,
      getFloatTimeDomainData: (a: Float32Array) => a.fill(0.5),
    }),
    createChannelMerger: () => node(),
  } as unknown as AudioContext;
  return { ctx, filters, gains, links };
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
    // gains: master, main, cue bus, phones, split main, split phones, then per deck volume, fade, cue
    m.channel('A').setVolume(0);
    expect(gains[6].gain.value).toBe(0);
    expect(gains[9].gain.value).toBe(1);
  });

  it('moves crossfade gains and reports RMS level', () => {
    const { ctx, gains } = fakeCtx();
    const m = createMixer(ctx);
    m.setCrossfader(1);
    expect(gains[7].gain.value).toBeCloseTo(0, 10);
    expect(gains[10].gain.value).toBe(1);
    expect(m.getLevel()).toBeCloseTo(0.5);
  });
});

describe('defaultOutputId', () => {
  it('finds the real device behind Default, by name or by group', () => {
    const out = (deviceId: string, label: string, groupId = '') => ({ kind: 'audiooutput', deviceId, label, groupId });
    expect(defaultOutputId([out('default', 'Default - Phones', 'g'), out('p', 'Phones', 'g'), out('s', 'Speakers', 'h')])).toBe('p');
    expect(defaultOutputId([out('default', '', 'h'), out('p', '', 'g'), out('s', '', 'h')])).toBe('s');
    expect(defaultOutputId([out('p', 'Phones')])).toBe('');
  });

  it('counts Default and the device it is as one device', () => {
    expect(routeFor({ main: '', cue: 'p' }, true, true, 'p')).toBe('split');
    expect(routeFor({ main: '', cue: 'p' }, true, true, 's')).toBe('separate');
  });
});

describe('routeFor', () => {
  it('plays the main mix in stereo until a deck is cued, then splits on one device', () => {
    expect(routeFor({ main: '', cue: '' }, false, true)).toBe('stereo');
    expect(routeFor({ main: '', cue: '' }, true, true)).toBe('split');
    expect(routeFor({ main: 'x', cue: 'x' }, true, true)).toBe('split');
  });
  it('sends the mixes to two devices when they differ and the browser allows it', () => {
    expect(routeFor({ main: '', cue: 'usb' }, false, true)).toBe('separate');
    expect(routeFor({ main: '', cue: 'usb' }, true, false)).toBe('split');
  });
});

describe('createMixer headphones', () => {
  it('cues a deck after its EQ, splits to the left ear, and goes back to stereo', () => {
    const { ctx, gains, links } = fakeCtx();
    const m = createMixer(ctx);
    expect(m.getRoute()).toBe('stereo');
    m.channel('B').setCue(true);
    expect(gains[11].gain.value).toBe(1);
    expect(gains[8].gain.value).toBe(0);
    expect(m.getRoute()).toBe('split');
    expect(m.getState().channels.B.cue).toBe(true);
    // headphone mix (split phones) on merger input 0 = left, main on input 1 = right
    expect(links.some(([from, , input]) => from === gains[5] && input === 0)).toBe(true);
    expect(links.some(([from, , input]) => from === gains[4] && input === 1)).toBe(true);
    m.channel('B').setCue(false);
    expect(m.getRoute()).toBe('stereo');
  });

  it('sets the main and headphone volumes', () => {
    const { ctx, gains } = fakeCtx();
    const m = createMixer(ctx);
    m.setMainVolume(0.5);
    m.setPhonesVolume(2);
    expect(gains[1].gain.value).toBe(0.5);
    expect(gains[3].gain.value).toBe(1);
    expect(m.getState()).toMatchObject({ main: 0.5, phones: 1 });
  });
});
