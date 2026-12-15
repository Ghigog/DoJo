// AudioWorklet: plays the track from a record turned by hand (see platter.ts), at any
// speed and either direction, interpolated sample by sample. Runs on the audio thread.
import { createPlatter, initialPlatter, moveHand, pushHand, release, turningPlatter, type Platter } from './platter';
import type { PlatterCommand, PlatterReport } from './platter-messages';

// The AudioWorkletGlobalScope is not in TypeScript's DOM lib.
declare const sampleRate: number;
declare const currentTime: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

/** Below this speed (times normal) the record fades toward silence, as a stopped one is. */
const QUIET_RATE = 0.06;
/** How fast the loudness follows the speed, in seconds. */
const ENVELOPE_SECONDS = 0.004;
/** Frames between position reports to the main thread. */
const REPORT_FRAMES = 512;

/** 4-point Hermite interpolation of `data` at fractional frame `x`. */
function sampleAt(data: Float32Array, x: number): number {
  const i = Math.floor(x);
  const t = x - i;
  const last = data.length - 1;
  const at = (k: number) => (k < 0 || k > last ? 0 : data[k]);
  const y0 = at(i - 1);
  const y1 = at(i);
  const y2 = at(i + 1);
  const y3 = at(i + 2);
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * t + c2) * t + c1) * t + y1;
}

class PlatterProcessor extends AudioWorkletProcessor {
  private channels: Float32Array[] = [];
  private platter: Platter | null = null;
  private seq = 0;
  private envelope = 0;
  private sinceReport = 0;
  private readonly envelopeStep = 1 - Math.exp(-1 / (sampleRate * ENVELOPE_SECONDS));

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<PlatterCommand>) => this.command(e.data);
  }

  private command(c: PlatterCommand) {
    this.seq = c.seq;
    switch (c.type) {
      case 'load':
        this.channels = c.channels;
        this.platter = null;
        break;
      case 'grab': {
        const duration = (this.channels[0]?.length ?? 0) / sampleRate;
        const state = initialPlatter(c.position, duration);
        this.platter = createPlatter(state, sampleRate);
        this.envelope = 0;
        break;
      }
      case 'start': {
        const duration = (this.channels[0]?.length ?? 0) / sampleRate;
        // Pressed at context time `at`: the record has been turning since then.
        const late = c.at === undefined ? 0 : Math.max(0, currentTime - c.at);
        const from = Math.min(c.position + late * c.rate, duration);
        this.platter = createPlatter(turningPlatter(from, c.rate, duration, sampleRate), sampleRate);
        this.envelope = 0;
        break;
      }
      case 'move':
        if (this.platter) moveHand(this.platter.state, c.target, c.spread);
        break;
      case 'push':
        if (this.platter) pushHand(this.platter.state, c.delta, c.spread);
        break;
      case 'release': {
        const p = this.platter;
        if (!p) break;
        const s = p.state;
        // Held still (the DJ waits for the beat with the record parked): it starts as if let go at `at`, already
        // at speed. A record let go mid-move just carries on from where it is.
        const still = s.held && s.glide === 0 && Math.abs(s.target - s.position) < 0.002;
        if (c.at !== undefined && c.rate > 0 && still) {
          const late = Math.max(0, currentTime - c.at);
          this.platter = createPlatter(turningPlatter(Math.min(s.position + late * c.rate, s.duration), c.rate, s.duration, sampleRate), sampleRate);
        } else release(s, c.rate);
        break;
      }
      case 'stop':
        this.platter = null;
        break;
    }
    this.report();
  }

  private report() {
    const message: PlatterReport = {
      seq: this.seq,
      time: currentTime,
      state: this.platter ? { ...this.platter.state } : null,
    };
    this.port.postMessage(message);
    this.sinceReport = 0;
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0];
    const platter = this.platter;
    const left = this.channels[0];
    if (!platter || !left || out.length === 0) return true; // outputs start silent
    const right = this.channels[1] ?? left;
    const frames = out[0].length;
    for (let i = 0; i < frames; i++) {
      const speed = Math.abs(platter.step());
      const loud = speed >= QUIET_RATE ? 1 : speed / QUIET_RATE;
      this.envelope += (loud - this.envelope) * this.envelopeStep;
      const x = platter.state.position * sampleRate;
      out[0][i] = sampleAt(left, x) * this.envelope;
      if (out.length > 1) out[1][i] = sampleAt(right, x) * this.envelope;
    }
    this.sinceReport += frames;
    if (this.sinceReport >= REPORT_FRAMES) {
      // Stamped with the time just after this block, which the state now describes.
      const message: PlatterReport = {
        seq: this.seq,
        time: currentTime + frames / sampleRate,
        state: { ...platter.state },
      };
      this.port.postMessage(message);
      this.sinceReport = 0;
    }
    return true;
  }
}

registerProcessor('dojo-platter', PlatterProcessor);
