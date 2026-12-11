import { describe, expect, it } from 'vitest';
import { TUTORIAL } from './lessons';
import { targetSpec, targetsFor } from './targets';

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
    expect(targetsFor('swop', 'do-swop:low', 'A')).toEqual([{ deck: 'A', control: 'low' }, { deck: 'B', control: 'low' }]);
    expect(targetsFor('raida', 'do-raida', 'A')).toEqual([{ deck: null, control: 'crossfader' }]);
  });

  it('reads "land it" per lesson', () => {
    expect(targetsFor('swop', 'land', 'A')).toEqual([{ deck: 'A', control: 'fader' }]);
    expect(targetsFor('kat', 'land', 'A')).toEqual([]);
  });

  it('marks nothing outside a step', () => {
    expect(targetsFor(null, 'play-in', 'A')).toEqual([]);
    expect(targetsFor('raida', null, 'A')).toEqual([]);
    expect(targetsFor('raida', 'play-in', null)).toEqual([]);
  });
});
