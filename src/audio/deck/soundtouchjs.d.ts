declare module 'soundtouchjs' {
  export class PitchShifter {
    constructor(
      context: BaseAudioContext,
      buffer: AudioBuffer,
      bufferSize: number,
      onEnd?: () => void,
    );
    readonly node: ScriptProcessorNode;
    readonly duration: number;
    readonly timePlayed: number;
    /** Getter is 0–100 of the track; the setter takes a fraction 0–1. */
    percentagePlayed: number;
    tempo: number;
    pitch: number;
    rate: number;
    connect(toNode: AudioNode): void;
    disconnect(): void;
  }
}
