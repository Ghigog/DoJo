import { describe, expect, it } from 'vitest';
import { TUTORIAL } from './lessons';
import type { DeckSnap, Snapshot } from '../tricks/signals';
import { pendingTargets, targetSpec, targetsFor } from './targets';

describe('lesson step targets', () => {
  it('has an entry for every step of every lesson', () => {
    const missing = TUTORIAL.flatMap((l) => l.steps.filter((s) => !targetSpec(l.trick, s.id)).map((s) => `${l.key} ${s.id}`));
    expect(missing).toEqual([]);
  });

  it('points at the incoming deck for its steps', () => {
    expect(targetsFor('raida', 'play-in', 'A')).toEqual([{ deck: 'B', control: 'play' }]);
    expect(targetsFor('raida', 'play-in', 'B')).toEqual([{ deck: 'A', control: 'play' }]);
  });

  it('marks both Lows for the bass swap and the crossfader with no deck', () => {
    expect(targetsFor('swop', 'do-swop:low', 'A')).toEqual([{ deck: 'A', control: 'low', way: 'down' }, { deck: 'B', control: 'low', way: 'up' }]);
    expect(targetsFor('raida', 'do-raida', 'A')).toEqual([{ deck: null, control: 'crossfader', way: 'B' }]);
  });

  it('reads "land it" per lesson', () => {
    expect(targetsFor('swop', 'land', 'A')).toEqual([{ deck: 'A', control: 'fader', way: 'down' }]);
    expect(targetsFor('kat', 'land', 'A')).toEqual([]);
  });

  it('says which way a control should go where the step wants it moved', () => {
    // The crossfader goes toward the new deck, whichever side that is.
    expect(targetsFor('raida', 'do-raida', 'B')[0].way).toBe('A');
    expect(targetsFor('raida', 'kill-in-low', 'A')).toEqual([{ deck: 'B', control: 'low', way: 'down' }]);
    expect(targetsFor('raida', 'bring-in-up', 'A')).toEqual([{ deck: 'B', control: 'fader', way: 'up' }, { deck: null, control: 'crossfader', way: 'B' }]);
    // A button has no way to go.
    expect(targetsFor('raida', 'play-in', 'A')[0].way).toBeUndefined();
  });

  it('marks nothing outside a step', () => {
    expect(targetsFor(null, 'play-in', 'A')).toEqual([]);
    expect(targetsFor('raida', null, 'A')).toEqual([]);
    expect(targetsFor('raida', 'play-in', null)).toEqual([]);
  });

  it('drops the ring from a control whose part of the step is already done', () => {
    const deck = (over: Partial<DeckSnap> = {}): DeckSnap => ({
      playing: true, position: 0, cue: 0, bpm: 120, beatOffset: 0, tempo: 0, key: null, volume: 0, eq: { low: 0, mid: 0, high: 0 }, ...over,
    });
    const snap = (a: DeckSnap, b: DeckSnap, crossfader = 0): Snapshot => ({ t: 0, decks: { A: a, B: b }, crossfader, level: 0 });
    // Scratcha!: B's fader already up, so only the record stays marked.
    expect(pendingTargets('scratcha', 'do-scratcha', 'A', snap(deck({ volume: 1 }), deck({ volume: 0.8 }))))
      .toEqual([{ deck: 'B', control: 'disc' }]);
    expect(pendingTargets('scratcha', 'do-scratcha', 'A', snap(deck({ volume: 1 }), deck()))).toHaveLength(2);
    // The Low swap: B's Low already up, A's still to go down.
    expect(pendingTargets('swop', 'do-swop:low', 'A', snap(deck(), deck()))).toEqual([{ deck: 'A', control: 'low', way: 'down' }]);
    // No snapshot yet: everything stays marked.
    expect(pendingTargets('scratcha', 'do-scratcha', 'A', null)).toHaveLength(2);
  });
});
