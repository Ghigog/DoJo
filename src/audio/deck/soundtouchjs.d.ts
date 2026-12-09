declare module 'soundtouchjs' {
  export class SoundTouch {
    tempo: number;
    pitch: number;
    rate: number;
  }
  export class WebAudioBufferSource {
    constructor(buffer: AudioBuffer);
  }
  export class SimpleFilter {
    constructor(source: WebAudioBufferSource, pipe: SoundTouch, onEnd?: () => void);
    /** Read head in source frames; setting it clears what soundtouch had queued. */
    sourcePosition: number;
    /** Fills `target` with interleaved stereo; returns frames written (0 at the end). */
    extract(target: Float32Array, numFrames: number): number;
    onEnd(): void;
  }
}
