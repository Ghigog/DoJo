import { describe, expect, it } from 'vitest';
import {
  initialCueState,
  pressCue,
  pressPause,
  pressPlay,
  pressPlayFromCue,
  releaseCue,
} from './cue';

describe('cue state machine', () => {
  it('defaults the cue point to 0', () => {
    expect(initialCueState.cuePoint).toBe(0);
  });

  it('paused + cue sets the cue point and previews; release snaps back and pauses', () => {
    const down = pressCue(initialCueState, 42);
    expect(down.state).toEqual({ transport: 'previewing', cuePoint: 42 });
    expect(down.effect).toEqual({ audio: 'play' });
    const up = releaseCue(down.state);
    expect(up.state.transport).toBe('paused');
    expect(up.effect).toEqual({ seekTo: 42, audio: 'pause' });
  });

  it('play while holding cue keeps playing after release', () => {
    const down = pressCue(initialCueState, 42);
    const play = pressPlay(down.state);
    expect(play.state.transport).toBe('playing');
    expect(play.effect).toEqual({});
    const up = releaseCue(play.state);
    expect(up.state.transport).toBe('playing');
    expect(up.effect).toEqual({});
  });

  it('playing + cue returns to the cue point and pauses', () => {
    const r = pressCue({ transport: 'playing', cuePoint: 42 }, 90);
    expect(r.state).toEqual({ transport: 'paused', cuePoint: 42 });
    expect(r.effect).toEqual({ seekTo: 42, audio: 'pause' });
  });

  it('play and pause toggle sound', () => {
    const p = pressPlay(initialCueState);
    expect(p.effect).toEqual({ audio: 'play' });
    expect(pressPause(p.state).effect).toEqual({ audio: 'pause' });
    expect(pressPause(initialCueState).effect).toEqual({});
  });

  it('play from cue seeks to the cue point and plays from any transport', () => {
    for (const transport of ['paused', 'playing', 'previewing'] as const) {
      const r = pressPlayFromCue({ transport, cuePoint: 12 });
      expect(r.state).toEqual({ transport: 'playing', cuePoint: 12 });
      expect(r.effect).toEqual({ seekTo: 12, audio: 'play' });
    }
    expect(pressPlayFromCue(initialCueState).effect).toEqual({ seekTo: 0, audio: 'play' });
  });
});
