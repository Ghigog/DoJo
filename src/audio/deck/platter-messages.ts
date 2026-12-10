import type { PlatterState } from './platter';

/** Main thread to scratch worklet. */
export type PlatterCommandBody =
  | { type: 'load'; channels: Float32Array[] }
  | { type: 'grab'; position: number }
  | { type: 'start'; position: number; rate: number }
  | { type: 'move'; target: number; spread: number }
  | { type: 'release'; rate: number }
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
