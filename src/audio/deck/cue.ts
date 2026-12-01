/** Pure cue-button state machine. The deck applies the returned effect to the audio. */
export type Transport = 'paused' | 'playing' | 'previewing';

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

export function pressCue(state: CueState, position: number): CueResult {
  switch (state.transport) {
    case 'playing':
      return {
        state: { ...state, transport: 'paused' },
        effect: { seekTo: state.cuePoint, audio: 'pause' },
      };
    case 'paused':
      return {
        state: { transport: 'previewing', cuePoint: position },
        effect: { audio: 'play' },
      };
    default:
      return { state, effect: none };
  }
}

export function releaseCue(state: CueState): CueResult {
  if (state.transport !== 'previewing') return { state, effect: none };
  return {
    state: { ...state, transport: 'paused' },
    effect: { seekTo: state.cuePoint, audio: 'pause' },
  };
}

export function pressPlay(state: CueState): CueResult {
  if (state.transport === 'playing') return { state, effect: none };
  // While previewing, sound is already running: just keep it going.
  return {
    state: { ...state, transport: 'playing' },
    effect: state.transport === 'paused' ? { audio: 'play' } : none,
  };
}

export function pressPause(state: CueState): CueResult {
  if (state.transport === 'paused') return { state, effect: none };
  return { state: { ...state, transport: 'paused' }, effect: { audio: 'pause' } };
}

/** Jump to the cue point (0:00 when none was set) and play, from any transport. */
export function pressPlayFromCue(state: CueState): CueResult {
  return {
    state: { ...state, transport: 'playing' },
    effect: { seekTo: state.cuePoint, audio: 'play' },
  };
}
