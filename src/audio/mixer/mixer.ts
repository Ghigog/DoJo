import { crossfadeGains, eqValueToDb } from './curves';
import { routeFor, type OutputChoice, type OutputRoute } from './route';

export type DeckId = 'A' | 'B';
export type EqBand = 'low' | 'mid' | 'high';

export interface MixerChannel {
  input: AudioNode;
  setVolume(volume: number): void;
  setEq(band: EqBand, value: number): void;
  /** Sends this deck to the headphones (after its EQ, before its fader and the crossfader). */
  setCue(on: boolean): void;
}

/** The values last set on the mixer's controls (what the DJ's hands did, not the audio). */
export interface MixerState {
  crossfader: number;
  channels: Record<DeckId, { volume: number; eq: Record<EqBand, number>; cue: boolean }>;
  /** The main mix's volume (what the room hears), 0..1. */
  main: number;
  /** The headphone mix's volume, 0..1. */
  phones: number;
}

/** Plays a stream on a chosen output device (the headphone mix on its own device). */
export interface SinkPlayer {
  setSink(deviceId: string): Promise<void>;
  start(): void;
  stop(): void;
}

export interface MixerOptions {
  /**
   * Makes the player for the headphone mix on a second device. Left out where the browser can't send
   * sound to a chosen device; the mix is then always split on the one output.
   */
  createSinkPlayer?: (stream: MediaStream) => SinkPlayer;
}

export interface Mixer {
  channel(id: DeckId): MixerChannel;
  /** A copy of the control values, for the trick detector. */
  getState(): MixerState;
  setCrossfader(x: number): void;
  setMainVolume(v: number): void;
  setPhonesVolume(v: number): void;
  /** Where the main and headphone mixes go ('' = the system default). */
  setOutputs(choice: OutputChoice): Promise<void>;
  getOutputs(): OutputChoice;
  /** Which device the system default ('') is now, so a picker naming that device counts as the same one. */
  setDefaultOutput(deviceId: string): void;
  /** How the two mixes are routed now (see `routeFor`). */
  getRoute(): OutputRoute;
  /** Whether each mix can go to its own device here. */
  canPickDevices(): boolean;
  /** Called after the route changes (a deck cued or uncued, a device picked). */
  onRouteChange(listener: (route: OutputRoute) => void): void;
  /** RMS level of the master output, 0..1. */
  getLevel(): number;
}

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

function createChannel(
  ctx: AudioContext, master: AudioNode, cueBus: AudioNode, state: MixerState['channels'][DeckId], onCue: () => void,
) {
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
  const cue = ctx.createGain();
  cue.gain.value = 0;
  low.connect(mid);
  mid.connect(high);
  high.connect(volume);
  volume.connect(fade);
  fade.connect(master);
  high.connect(cue);
  cue.connect(cueBus);

  const bands = { low, mid, high };
  const channel: MixerChannel = {
    input: low,
    setVolume(v) {
      volume.gain.value = clamp01(v);
      state.volume = volume.gain.value;
    },
    setEq(band, value) {
      bands[band].gain.value = eqValueToDb(value);
      state.eq[band] = Number.isFinite(value) ? Math.min(1, Math.max(-1, value)) : 0;
    },
    setCue(on) {
      if (state.cue === on) return;
      state.cue = on;
      cue.gain.value = on ? 1 : 0;
      onCue();
    },
  };
  return { channel, fade };
}

type SinkableContext = AudioContext & { setSinkId?: (id: string) => Promise<void> };

export function createMixer(ctx: AudioContext, options: MixerOptions = {}): Mixer {
  const master = ctx.createGain();
  const mainVolume = ctx.createGain();
  const analyser = ctx.createAnalyser();
  master.connect(mainVolume);
  mainVolume.connect(analyser);
  const cueBus = ctx.createGain();
  const phonesVolume = ctx.createGain();
  cueBus.connect(phonesVolume);

  // Split: each mix folded to mono, the headphone mix on the left, the main mix on the right.
  const mono = () => {
    const g = ctx.createGain();
    g.channelCount = 1;
    g.channelCountMode = 'explicit';
    g.channelInterpretation = 'speakers';
    return g;
  };
  const splitMain = mono();
  const splitPhones = mono();
  const merger = ctx.createChannelMerger(2);
  splitPhones.connect(merger, 0, 0);
  splitMain.connect(merger, 0, 1);

  const sinkCtx = ctx as SinkableContext;
  const canPick = Boolean(options.createSinkPlayer && typeof sinkCtx.setSinkId === 'function'
    && typeof ctx.createMediaStreamDestination === 'function');
  let sinkPlayer: SinkPlayer | null = null;
  let phonesStream: MediaStreamAudioDestinationNode | null = null;

  const flat = () => ({ volume: 1, eq: { low: 0, mid: 0, high: 0 }, cue: false });
  const state: MixerState = { crossfader: 0, channels: { A: flat(), B: flat() }, main: 1, phones: 1 };
  let outputs: OutputChoice = { main: '', cue: '' };
  let defaultId = '';
  let route: OutputRoute | null = null;
  const listeners: ((route: OutputRoute) => void)[] = [];

  const disconnect = (node: AudioNode) => {
    try {
      node.disconnect();
    } catch {
      // not connected
    }
  };
  const applyRoute = () => {
    const next = routeFor(outputs, state.channels.A.cue || state.channels.B.cue, canPick, defaultId);
    if (next === route) return;
    route = next;
    disconnect(analyser);
    disconnect(phonesVolume);
    disconnect(merger);
    sinkPlayer?.stop();
    if (next === 'split') {
      analyser.connect(splitMain);
      phonesVolume.connect(splitPhones);
      merger.connect(ctx.destination);
    } else {
      analyser.connect(ctx.destination);
      if (next === 'separate') {
        phonesStream ??= ctx.createMediaStreamDestination();
        phonesVolume.connect(phonesStream);
        sinkPlayer ??= options.createSinkPlayer!(phonesStream.stream);
        void sinkPlayer.setSink(outputs.cue).then(() => sinkPlayer?.start());
      }
    }
    for (const listener of listeners) listener(next);
  };

  const a = createChannel(ctx, master, cueBus, state.channels.A, applyRoute);
  const b = createChannel(ctx, master, cueBus, state.channels.B, applyRoute);
  const samples = new Float32Array(analyser.fftSize);

  const mixer: Mixer = {
    channel: (id) => (id === 'A' ? a.channel : b.channel),
    getState: () => ({
      crossfader: state.crossfader,
      channels: {
        A: { volume: state.channels.A.volume, eq: { ...state.channels.A.eq }, cue: state.channels.A.cue },
        B: { volume: state.channels.B.volume, eq: { ...state.channels.B.eq }, cue: state.channels.B.cue },
      },
      main: state.main,
      phones: state.phones,
    }),
    setCrossfader(x) {
      state.crossfader = Number.isFinite(x) ? Math.min(1, Math.max(-1, x)) : 0;
      const g = crossfadeGains(x);
      a.fade.gain.value = g.a;
      b.fade.gain.value = g.b;
    },
    setMainVolume(v) {
      state.main = clamp01(v);
      mainVolume.gain.value = state.main;
    },
    setPhonesVolume(v) {
      state.phones = clamp01(v);
      phonesVolume.gain.value = state.phones;
    },
    async setOutputs(choice) {
      outputs = { ...choice };
      if (canPick) {
        try {
          await sinkCtx.setSinkId!(choice.main);
        } catch {
          // the device went away: keep playing where it was
        }
        if (route === 'separate') await sinkPlayer?.setSink(choice.cue);
      }
      applyRoute();
    },
    getOutputs: () => ({ ...outputs }),
    setDefaultOutput(id) {
      if (id === defaultId) return;
      defaultId = id;
      applyRoute();
    },
    getRoute: () => route ?? 'stereo',
    canPickDevices: () => canPick,
    onRouteChange(listener) {
      listeners.push(listener);
    },
    getLevel() {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      return Math.min(1, Math.sqrt(sum / samples.length));
    },
  };
  mixer.setCrossfader(0);
  applyRoute();
  return mixer;
}

/** The real headphone player: an <audio> element playing the headphone mix on the chosen device. */
export function createAudioElementSink(stream: MediaStream): SinkPlayer {
  const audio = new Audio();
  audio.srcObject = stream;
  type SinkAudio = HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
  return {
    async setSink(id) {
      try {
        await (audio as SinkAudio).setSinkId?.(id);
      } catch {
        // the device went away
      }
    },
    start() {
      void audio.play().catch(() => {});
    },
    stop() {
      audio.pause();
    },
  };
}
