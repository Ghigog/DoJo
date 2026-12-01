/** One short grain of the scratch: which buffer, where to start, how fast. */
export interface Grain {
  reversed: boolean;
  /** Offset into the forward or the reversed buffer, in seconds. */
  offset: number;
  rate: number;
}

export const GRAIN_SECONDS = 0.05;
export const MIN_RATE = 0.05;
export const MAX_RATE = 4;
const FADE_SECONDS = 0.005;

/**
 * The grain that moves the record from `from` to `to` (seconds of track)
 * in `grainSeconds` of real time. Null when the record did not move.
 */
export function grainFor(
  from: number,
  to: number,
  grainSeconds: number,
  duration: number,
): Grain | null {
  if (to === from || duration <= 0) return null;
  const reversed = to < from;
  const start = Math.min(Math.max(from, 0), duration);
  const rate = Math.min(
    Math.max(Math.abs(to - from) / grainSeconds, MIN_RATE),
    MAX_RATE,
  );
  return { reversed, offset: reversed ? duration - start : start, rate };
}

export interface ScratchVoice {
  move(from: number, to: number): void;
}

export type ScratchVoiceFactory = (
  ctx: AudioContext,
  buffer: AudioBuffer,
  output: AudioNode,
) => ScratchVoice;

function reversedCopy(ctx: AudioContext, buffer: AudioBuffer): AudioBuffer {
  const copy = ctx.createBuffer(
    buffer.numberOfChannels,
    buffer.length,
    buffer.sampleRate,
  );
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    copy.copyToChannel(buffer.getChannelData(c).slice().reverse(), c);
  }
  return copy;
}

/** Plays grains of the buffer, forward or from a lazily built reversed copy. */
export const createScratchVoice: ScratchVoiceFactory = (ctx, buffer, output) => {
  let reversedBuffer: AudioBuffer | null = null;
  return {
    move(from, to) {
      const grain = grainFor(from, to, GRAIN_SECONDS, buffer.duration);
      if (!grain) return;
      if (grain.reversed) reversedBuffer ??= reversedCopy(ctx, buffer);
      const source = ctx.createBufferSource();
      source.buffer = grain.reversed ? reversedBuffer : buffer;
      source.playbackRate.value = grain.rate;
      const gain = ctx.createGain();
      const t = ctx.currentTime;
      const end = t + GRAIN_SECONDS;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(1, t + FADE_SECONDS);
      gain.gain.setValueAtTime(1, end - FADE_SECONDS);
      gain.gain.linearRampToValueAtTime(0, end);
      source.connect(gain).connect(output);
      source.onended = () => gain.disconnect();
      source.start(t, grain.offset, GRAIN_SECONDS * grain.rate);
      source.stop(end);
    },
  };
};
