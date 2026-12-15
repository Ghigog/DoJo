import processorUrl from './platter-processor.ts?worker&url';
import { positionAfter } from './platter';
import { copySteps, runSliced } from '../sliced';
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
  /**
   * Start the record turning at `rate` from `position`, at once (no hand, no spin-up). With `at` (context time),
   * it plays as if it had started then: the audio thread starts it later, that much further on.
   */
  start(position: number, rate: number, at?: number): void;
  /** The audio thread has the current track and can sound it now. */
  ready(): boolean;
  /** Move the hand to `target` seconds of track, getting there in `spread` seconds. */
  move(target: number, spread: number): void;
  /** Push the turning record on by `delta` seconds of track over `spread` seconds, the motor still running. */
  push(delta: number, spread: number): void;
  /**
   * Let go: the motor turns the record at `rate` (1 = normal speed, 0 = stopped). With `at` (context time), a
   * record held still plays as if let go then (see `start`).
   */
  release(rate: number, at?: number): void;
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
  let loads = 0;
  let report: PlatterReport | null = null;
  let grabSeq = 0;
  let releaseSeq = Infinity;
  let grabPosition = 0;
  let stopTimer: ReturnType<typeof setTimeout> | undefined;

  // While a track is being copied for the worklet, commands wait behind its 'load'.
  let copying = 0;
  let loaded = false;
  const post = (command: PlatterCommand, transfer: Transferable[]) => {
    if (node && !copying) node.port.postMessage(command, transfer);
    else queue.push([command, transfer]);
  };
  const flush = () => {
    if (!node || copying) return;
    for (const [command, transfer] of queue.splice(0)) node.port.postMessage(command, transfer);
  };
  const send = (body: PlatterCommandBody, transfer: Transferable[] = []) => {
    const command = { ...body, seq: ++seq } as PlatterCommand;
    post(command, transfer);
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
      flush();
    })
    .catch(() => {
      // No AudioWorklet (very old browser): scratching moves the playhead silently.
    });

  /** A record starts sounding at `position`. */
  const begin = (position: number) => {
    clearTimeout(stopTimer);
    stopTimer = undefined;
    grabPosition = position;
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(1, now + FADE_IN_SECONDS);
  };

  /** The latest report, if it already reflects the grab. */
  const current = () => (report && report.seq >= grabSeq && report.state ? report : null);

  return {
    load(buffer) {
      report = null;
      loaded = false;
      // The worklet gets its own copy of the track. Copied a slice at a time: one big copy
      // would hold the main thread long enough to glitch the other, playing deck.
      const id = ++loads;
      copying = id;
      // Its place in line: after what was sent before, before what is sent while copying.
      const at = queue.length;
      const loadSeq = ++seq;
      void (async () => {
        const channels: Float32Array[] = [];
        for (let c = 0; c < buffer.numberOfChannels; c++) {
          channels.push(await runSliced(copySteps(buffer.getChannelData(c))));
          if (loads !== id) return; // a newer track replaced this one
        }
        queue.splice(at, 0, [{ type: 'load', channels, seq: loadSeq }, channels.map((ch) => ch.buffer)]);
        copying = 0;
        loaded = true;
        flush();
      })();
    },
    grab(position) {
      begin(position);
      releaseSeq = Infinity;
      grabSeq = send({ type: 'grab', position });
    },
    start(position, rate, at) {
      begin(position);
      grabSeq = releaseSeq = send({ type: 'start', position, rate, ...(at === undefined ? {} : { at }) });
    },
    ready: () => node !== null && loaded && !copying,
    move(target, spread) {
      send({ type: 'move', target, spread });
    },
    push(delta, spread) {
      // Where the record will be depends on this push: wait for a report that has it.
      releaseSeq = send({ type: 'push', delta, spread });
    },
    release(rate, at) {
      releaseSeq = send({ type: 'release', rate, ...(at === undefined ? {} : { at }) });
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
