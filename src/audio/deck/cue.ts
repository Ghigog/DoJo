/**
 * Pure transport and cue-point state. The deck applies the returned effect to the audio.
 * Cue never starts or stops sound: Set cue marks the playhead, Jump to cue moves back to it,
 * and only Play / Pause change whether the deck is playing.
 */
export type Transport = 'paused' | 'playing';

export interface CueState {
  transport: Transport;
  cuePoint: number;
}

export interface CueEffect {
  /** Move the playhead here (seconds). */
  seekTo?: number;
  /** Start or stop sound. */
  audio?: 'play' | 'pause';
}

export interface CueResult {
  state: CueState;
  effect: CueEffect;
}

export const initialCueState: CueState = { transport: 'paused', cuePoint: 0 };

const none: CueEffect = {};

/** Mark the playhead as the cue point, playing or paused. */
export function setCue(state: CueState, position: number): CueResult {
  return { state: { ...state, cuePoint: position }, effect: none };
}

/** Move back to the cue point (0:00 when none was set), keeping play / pause as it is. */
export function jumpToCue(state: CueState): CueResult {
  return { state, effect: { seekTo: state.cuePoint } };
}

export function pressPlay(state: CueState): CueResult {
  if (state.transport === 'playing') return { state, effect: none };
  return { state: { ...state, transport: 'playing' }, effect: { audio: 'play' } };
}

export function pressPause(state: CueState): CueResult {
  if (state.transport === 'paused') return { state, effect: none };
  return { state: { ...state, transport: 'paused' }, effect: { audio: 'pause' } };
}
