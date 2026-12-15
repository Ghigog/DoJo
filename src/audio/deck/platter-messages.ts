import type { PlatterState } from './platter';

/** Main thread to scratch worklet. */
export type PlatterCommandBody =
  | { type: 'load'; channels: Float32Array[] }
  | { type: 'grab'; position: number }
  /**
   * Start turning at `rate` from `position`, as if from context time `at`: started later on the audio thread, it
   * starts that much further on, so the track keeps the time it was pressed at.
   */
  | { type: 'start'; position: number; rate: number; at?: number }
  | { type: 'move'; target: number; spread: number }
  /** Push the turning record on by `delta` seconds of track over `spread` seconds (negative holds it back). */
  | { type: 'push'; delta: number; spread: number }
  /**
   * Let go at `rate`. With `at` (context time), a record held still starts as if let go then: the audio thread
   * gets the message later, so it starts that much further on.
   */
  | { type: 'release'; rate: number; at?: number }
  | { type: 'stop' };

/** Every command carries a rising sequence number, echoed in reports. */
export type PlatterCommand = PlatterCommandBody & { seq: number };

/** Scratch worklet to main thread: the record at context time `time`, after command `seq`. */
export interface PlatterReport {
  seq: number;
  time: number;
  /** Null when no record is sounding. */
  state: PlatterState | null;
}
