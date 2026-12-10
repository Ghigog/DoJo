import { SimpleFilter, SoundTouch, WebAudioBufferSource } from 'soundtouchjs';

/** The slice of the time-stretcher the deck uses; lets tests inject a fake. */
export interface Shifter {
  /** Write-only, like soundtouchjs's own setters. */
  tempo: number;
  pitch: number;
  /** Getter is 0–100 of the track; the setter takes a fraction 0–1. */
  percentagePlayed: number;
  /** The source position soundtouch has read up to, in seconds (ahead of what is heard). */
  readonly timePlayed: number;
  /** While true each block is silence and the track does not move on. */
  silent: boolean;
  /**
   * Called just before each block is made, with the context time it will be heard at.
   * A seek made here starts that very block.
   */
  beforeBlock: ((playbackTime: number) => void) | null;
  /**
   * From beforeBlock only: make this very block start at `seconds` of track, found by
   * matching soundtouch's output against the track (its first output lands a few ms off).
   */
  startBlockAt(seconds: number): void;
  /**
   * The track position heard at context time `time`, from the blocks already made: each block
   * knows when it plays and where in the track it starts. Null while nothing is playing.
   */
  heardAt?(time: number): number | null;
  connect(node: AudioNode): void;
  disconnect(): void;
}

export type ShifterFactory = (
  ctx: AudioContext,
  buffer: AudioBuffer,
  onEnd: () => void,
) => Shifter;

export const BUFFER_SIZE = 4096;
/**
 * After a seek, soundtouch's first output is some ms off the seek point (it skips its first
 * overlap, then its best-match search wanders with the music). So startBlockAt seeks this
 * far early, makes a probe, and finds the spot by matching it against the track.
 */
const ALIGN_MARGIN = 1536;
const PROBE_FRAMES = 4096;
const MATCH_FRAMES = 512;

/** Frame in `probe` (interleaved stereo, `frames` long) where `reference` best lines up. */
export function bestMatch(probe: Float32Array, frames: number, reference: Float32Array, maxOffset: number): number {
  const length = Math.min(MATCH_FRAMES, reference.length);
  let best = 0;
  let bestScore = -Infinity;
  const last = Math.min(maxOffset, frames - length);
  for (let k = 0; k <= last; k++) {
    let score = 0;
    for (let i = 0; i < length; i++) score += probe[(k + i) * 2] * reference[i];
    if (score > bestScore) {
      bestScore = score;
      best = k;
    }
  }
  return best;
}

/**
 * Where the stretcher's output is in the track, block by block. soundtouch turns `tempo` seconds
 * of track into each second of output, so a block of `frames` frames moves the track on by
 * `frames * tempo`; a seek or an aligned start says where the next block begins.
 */
export function createHeardClock(rate: number) {
  let next = 0;
  let last: { time: number; position: number; tempo: number } | null = null;
  return {
    /** The next block starts here (seconds of track). */
    seek(position: number) {
      next = position;
    },
    /** A block of `frames` frames was made, to be heard from context time `time`. */
    block(time: number, frames: number, tempo: number) {
      if (frames <= 0) return;
      last = { time, position: next, tempo };
      next += (frames * tempo) / rate;
    },
    /** Nothing is heard (paused, or held silent): forget the last block. */
    stop() {
      last = null;
    },
    at(time: number): number | null {
      if (!last) return null;
      return Math.max(last.position + (time - last.time) * last.tempo, 0);
    },
  };
}

/** soundtouchjs's PitchShifter, rebuilt so the deck can hold it silent and seek on the audio clock. */
export const createSoundtouchShifter: ShifterFactory = (ctx, buffer, onEnd) => {
  const soundtouch = new SoundTouch();
  const filter = new SimpleFilter(new WebAudioBufferSource(buffer), soundtouch, onEnd);
  const node = ctx.createScriptProcessor(BUFFER_SIZE, 2, 2);
  const samples = new Float32Array(BUFFER_SIZE * 2);
  const probe = new Float32Array(PROBE_FRAMES * 2);
  const rate = ctx.sampleRate;
  // Probe frames waiting to be played before soundtouch is asked for more.
  let carry: Float32Array | null = null;
  let alignTo: number | null = null;
  let tempo = 1;
  const heard = createHeardClock(rate);
  const fill = (): number => {
    let frames = 0;
    if (carry) {
      const n = Math.min(carry.length / 2, BUFFER_SIZE);
      samples.set(carry.subarray(0, n * 2));
      carry = n * 2 < carry.length ? carry.subarray(n * 2) : null;
      frames = n;
    }
    if (frames < BUFFER_SIZE) {
      frames += filter.extract(samples.subarray(frames * 2), BUFFER_SIZE - frames);
    }
    return frames;
  };
  const align = (target: number) => {
    const start = Math.max(target - ALIGN_MARGIN, 0);
    filter.sourcePosition = start;
    const frames = filter.extract(probe, PROBE_FRAMES);
    const reference = buffer.getChannelData(0).subarray(target, target + MATCH_FRAMES);
    const k = reference.length > 0 ? bestMatch(probe, frames, reference, 2 * ALIGN_MARGIN) : 0;
    carry = probe.slice(k * 2, frames * 2);
  };
  const shifter: Shifter = {
    silent: false,
    beforeBlock: null,
    set tempo(value: number) {
      tempo = value;
      soundtouch.tempo = value;
    },
    set pitch(value: number) {
      soundtouch.pitch = value;
    },
    get percentagePlayed() {
      return (100 * filter.sourcePosition) / (buffer.duration * rate);
    },
    set percentagePlayed(fraction: number) {
      carry = null;
      filter.sourcePosition = Math.floor(fraction * buffer.duration * rate);
      heard.seek(filter.sourcePosition / rate);
    },
    startBlockAt(seconds) {
      alignTo = Math.min(Math.max(Math.round(seconds * rate), 0), buffer.length);
      heard.seek(alignTo / rate);
    },
    heardAt: (time) => heard.at(time),
    get timePlayed() {
      return filter.sourcePosition / rate;
    },
    connect(to) {
      node.connect(to);
    },
    disconnect() {
      node.disconnect();
      heard.stop();
    },
  };
  node.onaudioprocess = (e) => {
    shifter.beforeBlock?.(e.playbackTime);
    const left = e.outputBuffer.getChannelData(0);
    const right = e.outputBuffer.getChannelData(1);
    if (shifter.silent) {
      left.fill(0);
      right.fill(0);
      heard.stop();
      return;
    }
    if (alignTo !== null) {
      align(alignTo);
      alignTo = null;
    }
    const frames = fill();
    heard.block(e.playbackTime, frames, tempo);
    if (frames === 0) filter.onEnd();
    for (let i = 0; i < frames; i++) {
      left[i] = samples[i * 2];
      right[i] = samples[i * 2 + 1];
    }
    left.fill(0, frames);
    right.fill(0, frames);
  };
  return shifter;
};
