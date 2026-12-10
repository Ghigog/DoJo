import { crossfadeGains, eqValueToDb } from './curves';

export type DeckId = 'A' | 'B';
export type EqBand = 'low' | 'mid' | 'high';

export interface MixerChannel {
  input: AudioNode;
  setVolume(volume: number): void;
  setEq(band: EqBand, value: number): void;
}

/** The values last set on the mixer's controls (what the DJ's hands did, not the audio). */
export interface MixerState {
  crossfader: number;
  channels: Record<DeckId, { volume: number; eq: Record<EqBand, number> }>;
}

export interface Mixer {
  channel(id: DeckId): MixerChannel;
  /** A copy of the control values, for the trick detector. */
  getState(): MixerState;
  setCrossfader(x: number): void;
  /** RMS level of the master output, 0..1. */
  getLevel(): number;
}

function createChannel(ctx: AudioContext, master: AudioNode, state: MixerState['channels'][DeckId]) {
  const low = ctx.createBiquadFilter();
  low.type = 'lowshelf';
  low.frequency.value = 250;
  const mid = ctx.createBiquadFilter();
  mid.type = 'peaking';
  mid.frequency.value = 1000;
  const high = ctx.createBiquadFilter();
  high.type = 'highshelf';
  high.frequency.value = 4000;
  const volume = ctx.createGain();
  const fade = ctx.createGain();
  low.connect(mid);
  mid.connect(high);
  high.connect(volume);
  volume.connect(fade);
  fade.connect(master);

  const bands = { low, mid, high };
  const channel: MixerChannel = {
    input: low,
    setVolume(v) {
      volume.gain.value = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
      state.volume = volume.gain.value;
    },
    setEq(band, value) {
      bands[band].gain.value = eqValueToDb(value);
      state.eq[band] = Number.isFinite(value) ? Math.min(1, Math.max(-1, value)) : 0;
    },
  };
  return { channel, fade };
}

export function createMixer(ctx: AudioContext): Mixer {
  const master = ctx.createGain();
  const analyser = ctx.createAnalyser();
  master.connect(analyser);
  analyser.connect(ctx.destination);

  const flat = () => ({ volume: 1, eq: { low: 0, mid: 0, high: 0 } });
  const state: MixerState = { crossfader: 0, channels: { A: flat(), B: flat() } };
  const a = createChannel(ctx, master, state.channels.A);
  const b = createChannel(ctx, master, state.channels.B);
  const samples = new Float32Array(analyser.fftSize);

  const mixer: Mixer = {
    channel: (id) => (id === 'A' ? a.channel : b.channel),
    getState: () => ({
      crossfader: state.crossfader,
      channels: {
        A: { volume: state.channels.A.volume, eq: { ...state.channels.A.eq } },
        B: { volume: state.channels.B.volume, eq: { ...state.channels.B.eq } },
      },
    }),
    setCrossfader(x) {
      state.crossfader = Number.isFinite(x) ? Math.min(1, Math.max(-1, x)) : 0;
      const g = crossfadeGains(x);
      a.fade.gain.value = g.a;
      b.fade.gain.value = g.b;
    },
    getLevel() {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      return Math.min(1, Math.sqrt(sum / samples.length));
    },
  };
  mixer.setCrossfader(0);
  return mixer;
}
