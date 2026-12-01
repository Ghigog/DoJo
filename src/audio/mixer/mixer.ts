import { crossfadeGains, eqValueToDb } from './curves';

export type DeckId = 'A' | 'B';
export type EqBand = 'low' | 'mid' | 'high';

export interface MixerChannel {
  input: AudioNode;
  setVolume(volume: number): void;
  setEq(band: EqBand, value: number): void;
}

export interface Mixer {
  channel(id: DeckId): MixerChannel;
  setCrossfader(x: number): void;
  /** RMS level of the master output, 0..1. */
  getLevel(): number;
}

function createChannel(ctx: AudioContext, master: AudioNode) {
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
    },
    setEq(band, value) {
      bands[band].gain.value = eqValueToDb(value);
    },
  };
  return { channel, fade };
}

export function createMixer(ctx: AudioContext): Mixer {
  const master = ctx.createGain();
  const analyser = ctx.createAnalyser();
  master.connect(analyser);
  analyser.connect(ctx.destination);

  const a = createChannel(ctx, master);
  const b = createChannel(ctx, master);
  const samples = new Float32Array(analyser.fftSize);

  const mixer: Mixer = {
    channel: (id) => (id === 'A' ? a.channel : b.channel),
    setCrossfader(x) {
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
