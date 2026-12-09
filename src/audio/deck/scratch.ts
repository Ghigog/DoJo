import processorUrl from './platter-processor.ts?worker&url';
import { positionAfter } from './platter';
import type { PlatterCommand, PlatterCommandBody, PlatterReport } from './platter-messages';

/**
 * The record under the hand: plays the track at whatever speed and direction the hand
 * turns it, continuously, from an AudioWorklet (see platter.ts).
 */
export interface ScratchVoice {
  /** Hand the voice a newly loaded track. */
  load(buffer: AudioBuffer): void;
  /** Put a hand on the record at `position` seconds and start sounding it. */
  grab(position: number): void;
  /** Move the hand to `target` seconds of track, getting there in `spread` seconds. */
  move(target: number, spread: number): void;
  /** Let go: the motor turns the record at `rate` (1 = normal speed, 0 = stopped). */
  release(rate: number): void;
  /** Where the record is now, in seconds of track. */
  position(): number;
  /**
   * Where the record will be at context time `time`, once the audio thread has taken the
   * last release; null until then.
   */
  positionAt(time: number): number | null;
  /** Fade out over [when, when + fade] (context time), then go quiet. */
  fadeOut(when: number, fade: number): void;
}

export type ScratchVoiceFactory = (ctx: AudioContext, output: AudioNode) => ScratchVoice;

const FADE_IN_SECONDS = 0.005;

const modules = new WeakMap<BaseAudioContext, Promise<void>>();
function loadModule(ctx: AudioContext): Promise<void> {
  let loading = modules.get(ctx);
  if (!loading) {
    loading = ctx.audioWorklet.addModule(processorUrl);
    modules.set(ctx, loading);
  }
  return loading;
}

export const createScratchVoice: ScratchVoiceFactory = (ctx, output) => {
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(output);
  let node: AudioWorkletNode | null = null;
  const queue: [PlatterCommand, Transferable[]][] = [];
  let seq = 0;
  let report: PlatterReport | null = null;
  let grabSeq = 0;
  let releaseSeq = Infinity;
  let grabPosition = 0;
  let stopTimer: ReturnType<typeof setTimeout> | undefined;

  const send = (body: PlatterCommandBody, transfer: Transferable[] = []) => {
    const command = { ...body, seq: ++seq } as PlatterCommand;
    if (node) node.port.postMessage(command, transfer);
    else queue.push([command, transfer]);
    return command.seq;
  };

  loadModule(ctx)
    .then(() => {
      node = new AudioWorkletNode(ctx, 'dojo-platter', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      node.port.onmessage = (e: MessageEvent<PlatterReport>) => {
        report = e.data;
      };
      node.connect(gain);
      for (const [command, transfer] of queue.splice(0)) node.port.postMessage(command, transfer);
    })
    .catch(() => {
      // No AudioWorklet (very old browser): scratching moves the playhead silently.
    });

  /** The latest report, if it already reflects the grab. */
  const current = () => (report && report.seq >= grabSeq && report.state ? report : null);

  return {
    load(buffer) {
      report = null;
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) =>
        buffer.getChannelData(c).slice(),
      );
      send({ type: 'load', channels }, channels.map((c) => c.buffer));
    },
    grab(position) {
      clearTimeout(stopTimer);
      stopTimer = undefined;
      grabPosition = position;
      releaseSeq = Infinity;
      grabSeq = send({ type: 'grab', position });
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(1, now + FADE_IN_SECONDS);
    },
    move(target, spread) {
      send({ type: 'move', target, spread });
    },
    release(rate) {
      releaseSeq = send({ type: 'release', rate });
    },
    position() {
      const r = current();
      if (!r?.state) return grabPosition;
      return positionAfter(r.state, ctx.currentTime - r.time, ctx.sampleRate);
    },
    positionAt(time) {
      const r = current();
      if (!r?.state || r.seq < releaseSeq || r.state.held) return null;
      return positionAfter(r.state, time - r.time, ctx.sampleRate);
    },
    fadeOut(when, fade) {
      const g = gain.gain;
      g.cancelScheduledValues(when);
      g.setValueAtTime(1, when);
      g.linearRampToValueAtTime(0, when + fade);
      clearTimeout(stopTimer);
      const ms = Math.max(when + fade - ctx.currentTime, 0) * 1000 + 50;
      stopTimer = setTimeout(() => {
        stopTimer = undefined;
        send({ type: 'stop' });
      }, ms);
    },
  };
};
