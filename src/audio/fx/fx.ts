import { runSliced } from '../sliced';
import {
  delayParams,
  echoParams,
  filterParams,
  flangerParams,
  phaserParams,
  reverbParams,
  type EffectId,
} from './params';

/**
 * One deck's effects unit (the FX pad): one effect at a time, driven by the pad's X and Y,
 * blended with the clean track by Wet, and Bypass to hear the clean track alone.
 * Sits between the deck player and its mixer channel.
 */
export interface DeckFx {
  /** Where the deck player plays into. */
  input: AudioNode;
  /** Picks the effect (null: none). */
  select(id: EffectId | null): void;
  /** The pad's position, 0..1 each, right and up are "more". */
  setXY(x: number, y: number): void;
  /** 0 = clean only, 1 = effect only. */
  setWet(wet: number): void;
  setBypass(bypass: boolean): void;
  /** The tempo the deck plays at now (null: no BPM), so Echo stays on the beat. */
  setBpm(bpm: number | null): void;
  getState(): FxState;
}

export interface FxState {
  effect: EffectId | null;
  x: number;
  y: number;
  wet: number;
  bypass: boolean;
}

/** One effect's nodes: clean in, the whole processed sound out (clean included where it belongs). */
interface Unit {
  input: AudioNode;
  output: AudioNode;
  set(x: number, y: number, bpm: number | null): void;
}

const SMOOTH = 0.015;

function setParam(ctx: BaseAudioContext, param: AudioParam, value: number, smooth = SMOOTH) {
  if (typeof param.setTargetAtTime === 'function') {
    param.cancelScheduledValues?.(ctx.currentTime);
    param.setTargetAtTime(value, ctx.currentTime, smooth);
  } else {
    param.value = value;
  }
}

function createFilter(ctx: AudioContext): Unit {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  lp.connect(hp);
  return {
    input: lp,
    output: hp,
    set(x, y) {
      const f = filterParams(x, y);
      setParam(ctx, lp.frequency, f.lowpass);
      setParam(ctx, hp.frequency, f.highpass);
      setParam(ctx, lp.Q, f.lowpassQ);
      setParam(ctx, hp.Q, f.highpassQ);
    },
  };
}

function createEcho(ctx: AudioContext): Unit {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const delay = ctx.createDelay(6);
  const feedback = ctx.createGain();
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 6000;
  input.connect(output);
  input.connect(delay);
  delay.connect(tone);
  tone.connect(feedback);
  feedback.connect(delay);
  tone.connect(output);
  return {
    input,
    output,
    set(x, y, bpm) {
      const e = echoParams(x, y, bpm);
      setParam(ctx, delay.delayTime, e.seconds, 0.05);
      setParam(ctx, feedback.gain, e.feedback);
    },
  };
}

function createDelay(ctx: AudioContext): Unit {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const delay = ctx.createDelay(2);
  const feedback = ctx.createGain();
  input.connect(output);
  input.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(output);
  return {
    input,
    output,
    set(x, y) {
      const d = delayParams(x, y);
      setParam(ctx, delay.delayTime, d.seconds, 0.05);
      setParam(ctx, feedback.gain, d.feedback);
    },
  };
}

function createPhaser(ctx: AudioContext): Unit {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dry = ctx.createGain();
  dry.gain.value = 0.7;
  const wet = ctx.createGain();
  wet.gain.value = 0.7;
  const feedback = ctx.createGain();
  const lfo = ctx.createOscillator();
  const swing = ctx.createGain();
  lfo.connect(swing);
  const stages = Array.from({ length: 4 }, () => {
    const stage = ctx.createBiquadFilter();
    stage.type = 'allpass';
    stage.frequency.value = phaserParams(0.5, 0.5).centre;
    stage.Q.value = 0.7;
    swing.connect(stage.frequency);
    return stage;
  });
  input.connect(dry);
  dry.connect(output);
  input.connect(stages[0]);
  for (let i = 1; i < stages.length; i++) stages[i - 1].connect(stages[i]);
  const last = stages[stages.length - 1];
  last.connect(feedback);
  feedback.connect(stages[0]);
  last.connect(wet);
  wet.connect(output);
  lfo.start();
  return {
    input,
    output,
    set(x, y) {
      const p = phaserParams(x, y);
      setParam(ctx, lfo.frequency, p.rate);
      setParam(ctx, swing.gain, p.swing);
      setParam(ctx, feedback.gain, p.feedback);
    },
  };
}

/** A stereo impulse: noise that dies away over `decay` seconds. */
function* impulse(ctx: BaseAudioContext, decay: number): Generator<void, AudioBuffer> {
  const length = Math.max(1, Math.floor(ctx.sampleRate * decay));
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
      if ((i & 8191) === 0) yield;
    }
  }
  return buffer;
}

function createReverb(ctx: AudioContext): Unit {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const convolver = ctx.createConvolver();
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  const send = ctx.createGain();
  send.gain.value = 0.7;
  input.connect(output);
  input.connect(convolver);
  convolver.connect(tone);
  tone.connect(send);
  send.connect(output);
  const made = new Map<number, Promise<AudioBuffer>>();
  let wanted = -1;
  return {
    input,
    output,
    set(x, y) {
      const r = reverbParams(x, y);
      setParam(ctx, tone.frequency, r.tone);
      if (r.size === wanted) return;
      wanted = r.size;
      let ir = made.get(r.size);
      if (!ir) {
        // Made a slice at a time: a long impulse in one go would hold the main thread.
        ir = runSliced(impulse(ctx, r.decay));
        made.set(r.size, ir);
      }
      void ir.then((buffer) => {
        if (wanted === r.size) convolver.buffer = buffer;
      });
    },
  };
}

function createFlanger(ctx: AudioContext): Unit {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const delay = ctx.createDelay(0.05);
  delay.delayTime.value = 0.004;
  const feedback = ctx.createGain();
  const lfo = ctx.createOscillator();
  const swing = ctx.createGain();
  const dry = ctx.createGain();
  dry.gain.value = 0.7;
  const wet = ctx.createGain();
  wet.gain.value = 0.7;
  lfo.connect(swing);
  swing.connect(delay.delayTime);
  input.connect(dry);
  dry.connect(output);
  input.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(wet);
  wet.connect(output);
  lfo.start();
  return {
    input,
    output,
    set(x, y) {
      const f = flangerParams(x, y);
      setParam(ctx, lfo.frequency, f.rate);
      setParam(ctx, swing.gain, f.sweep);
      setParam(ctx, feedback.gain, f.feedback);
    },
  };
}

const BUILDERS: Record<EffectId, (ctx: AudioContext) => Unit> = {
  filter: createFilter,
  echo: createEcho,
  delay: createDelay,
  reverb: createReverb,
  flanger: createFlanger,
  phaser: createPhaser,
};

export function createDeckFx(ctx: AudioContext, output: AudioNode): DeckFx {
  const input = ctx.createGain();
  const dry = ctx.createGain();
  const wetGain = ctx.createGain();
  wetGain.gain.value = 0;
  input.connect(dry);
  dry.connect(output);
  wetGain.connect(output);

  const state: FxState = { effect: null, x: 0.5, y: 0.5, wet: 1, bypass: false };
  let bpm: number | null = null;
  const units = new Map<EffectId, Unit>();
  let current: Unit | null = null;

  const mix = () => {
    const on = !!current && !state.bypass;
    const wet = on ? state.wet : 0;
    // Linear: the clean and processed sounds are mostly the same signal, so no equal-power bump.
    setParam(ctx, dry.gain, 1 - wet);
    setParam(ctx, wetGain.gain, wet);
  };

  return {
    input,
    select(id) {
      if (id === state.effect) return;
      if (current) {
        input.disconnect(current.input);
        current.output.disconnect();
      }
      state.effect = id;
      current = null;
      if (id) {
        let unit = units.get(id);
        if (!unit) {
          unit = BUILDERS[id](ctx);
          units.set(id, unit);
        }
        current = unit;
        unit.set(state.x, state.y, bpm);
        input.connect(unit.input);
        unit.output.connect(wetGain);
      }
      mix();
    },
    setXY(x, y) {
      state.x = Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0.5));
      state.y = Math.min(1, Math.max(0, Number.isFinite(y) ? y : 0.5));
      current?.set(state.x, state.y, bpm);
    },
    setWet(wet) {
      state.wet = Math.min(1, Math.max(0, Number.isFinite(wet) ? wet : 1));
      mix();
    },
    setBypass(bypass) {
      state.bypass = bypass;
      mix();
    },
    setBpm(newBpm) {
      if (newBpm === bpm) return;
      bpm = newBpm;
      current?.set(state.x, state.y, bpm);
    },
    getState: () => ({ ...state }),
  };
}
