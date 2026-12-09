import { describe, expect, it } from 'vitest';
import { initialCueState, jumpToCue, pressPause, pressPlay, setCue } from './cue';

describe('cue state machine', () => {
  it('defaults the cue point to 0', () => {
    expect(initialCueState.cuePoint).toBe(0);
  });

  it('set cue marks the playhead and never plays or pauses', () => {
    for (const transport of ['paused', 'playing'] as const) {
      const r = setCue({ transport, cuePoint: 0 }, 42);
      expect(r.state).toEqual({ transport, cuePoint: 42 });
      expect(r.effect).toEqual({});
    }
  });

  it('jump to cue seeks to the cue point and keeps play / pause', () => {
    for (const transport of ['paused', 'playing'] as const) {
      const r = jumpToCue({ transport, cuePoint: 12 });
      expect(r.state).toEqual({ transport, cuePoint: 12 });
      expect(r.effect).toEqual({ seekTo: 12 });
    }
    expect(jumpToCue(initialCueState).effect).toEqual({ seekTo: 0 });
  });

  it('play and pause toggle sound', () => {
    const p = pressPlay(initialCueState);
    expect(p.effect).toEqual({ audio: 'play' });
    expect(pressPlay(p.state).effect).toEqual({});
    expect(pressPause(p.state).effect).toEqual({ audio: 'pause' });
    expect(pressPause(initialCueState).effect).toEqual({});
  });
});
