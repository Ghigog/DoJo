import { describe, expect, it } from 'vitest';
import { choiceScore, keyRank, nudgeFor, pickNext, planTransition, SCRIPTS, scriptEnd, startBeat, STYLES, type TrackChoice } from './plan';

const t = (id: string, bpm: number | null, key: string | null = null): TrackChoice => ({ id, title: id, bpm, key });

describe('pickNext', () => {
  const tracks = [t('a', 120, '8A'), t('b', 124, '9A'), t('c', 122, '2B'), t('d', 170, '8A'), t('e', null)];

  it('never picks the playing track, an unknown BPM or one out of the slider’s reach', () => {
    for (let i = 0; i < 20; i++) {
      const pick = pickNext(tracks, { bpm: 120, key: '8A' }, new Set(), 'a', () => i / 20);
      expect(['b', 'c']).toContain(pick?.id);
    }
  });

  it('prefers a key that fits over a closer tempo', () => {
    expect(choiceScore(tracks[1], { bpm: 120, key: '8A' })!).toBeLessThan(choiceScore(tracks[2], { bpm: 120, key: '8A' })!);
    expect(pickNext(tracks, { bpm: 120, key: '8A' }, new Set(), 'a', () => 0)?.id).toBe('b');
  });

  it('plays the others before coming back to one already played', () => {
    expect(pickNext(tracks, { bpm: 120, key: '8A' }, new Set(['b']), 'a', () => 0)?.id).toBe('c');
    expect(pickNext(tracks, { bpm: 120, key: '8A' }, new Set(['b', 'c']), 'a', () => 0)?.id).toBe('b');
  });

  it('picks anything with a BPM for the first track, and nothing from an empty crate', () => {
    expect(pickNext(tracks, { bpm: null, key: null }, new Set(), null, () => 0.99)?.bpm).not.toBeNull();
    expect(pickNext([t('e', null)], { bpm: 120, key: null }, new Set(), null)).toBeNull();
  });

  it('ranks keys: same, next door, unknown, clash', () => {
    expect([keyRank('8A', '8A'), keyRank('8A', '9A'), keyRank('8A', null), keyRank('8A', '2B')]).toEqual([0, 1, 2, 3]);
  });
});

describe('startBeat', () => {
  it('starts on the last section that leaves the transition room before the end', () => {
    expect(startBeat(0, 388, 64)).toEqual({ beat: 320, late: false });
    expect(startBeat(0, 388, 33)).toEqual({ beat: 352, late: false });
  });

  it('is late (the next bar) when no section is far enough ahead', () => {
    expect(startBeat(340, 388, 64)).toEqual({ beat: 344, late: true });
  });
});

describe('planTransition', () => {
  it('never uses the same move twice in a row', () => {
    for (let i = 0; i < 10; i++) expect(planTransition(0, 388, 'blend', () => i / 10).script.style).not.toBe('blend');
  });

  it('falls back to a cut on the next bar when it is too late for a phrase', () => {
    const plan = planTransition(350, 388, null, () => 0);
    expect(plan.script.style).toBe('cut');
    expect(plan.beat % 4).toBe(0);
  });
});

describe('scripts', () => {
  it('every move ends with the crossfader in the middle and the old deck stopped within its length', () => {
    for (const style of STYLES) {
      const s = SCRIPTS[style];
      const stop = s.steps.find((x) => 'stop' in x)!;
      expect(stop.at).toBeLessThanOrEqual(s.length);
      const xf = s.steps.filter((x) => 'part' in x && x.part === 'crossfader');
      if (s.prep.crossfader === 'out-end') expect(xf.at(-1)).toMatchObject({ to: 'centre' });
      expect(scriptEnd(s)).toBeGreaterThanOrEqual(s.length);
    }
  });
});

describe('nudgeFor', () => {
  it('slows the new deck when it is ahead, speeds it when behind, lets go once close', () => {
    expect(nudgeFor(15, 0)).toBe(-1);
    expect(nudgeFor(-15, 0)).toBe(1);
    expect(nudgeFor(5, 0)).toBe(0);
    expect(nudgeFor(5, -1)).toBe(-1);
    expect(nudgeFor(1, -1)).toBe(0);
    expect(nudgeFor(-4, -1)).toBe(0); // crossed over
  });
});
