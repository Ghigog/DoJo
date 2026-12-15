import { describe, expect, it } from 'vitest';
import type { DeckSnap, Snapshot } from '../../game/tricks/signals';
import { beatTimes, createLockClock, kickGap, matchWords } from './match';

const deck = (over: Partial<DeckSnap> = {}): DeckSnap => ({
  playing: true,
  position: 10,
  cue: 0,
  bpm: 120,
  beatOffset: 0,
  tempo: 0,
  key: null,
  volume: 1,
  eq: { low: 0, mid: 0, high: 0 },
  ...over,
});
const snap = (a: Partial<DeckSnap>, b: Partial<DeckSnap>, t = 0): Snapshot => ({ t, decks: { A: deck(a), B: deck(b) }, crossfader: 0, level: 0 });

describe('match view readings', () => {
  it('says how far behind or ahead a deck kicks, in ms', () => {
    const s = snap({ position: 10 }, { position: 10 - 0.036 });
    expect(kickGap(s, 'B')!.ms).toBeCloseTo(-36, 6);
    expect(kickGap(s, 'A')!.ms).toBeCloseTo(36, 6);
    expect(matchWords(s, 'B', kickGap(s, 'B')!, false)).toEqual({ head: 'B 36 ms behind', sub: 'Push the record on.', good: false });
    expect(matchWords(s, 'A', kickGap(s, 'A')!, false).sub).toBe('Hold the record back.');
  });

  it('needs the other deck playing and both grids', () => {
    expect(kickGap(snap({ playing: false }, {}), 'B')).toBeNull();
    expect(kickGap(snap({}, { bpm: null }), 'B')).toBeNull();
  });

  it('says hold it there within 20 ms, and Locked once that held 4 beats', () => {
    const lock = createLockClock();
    const at = (t: number) => snap({ position: 10 + t }, { position: 10 + t + 0.012 }, t);
    expect(lock.read(0, kickGap(at(0), 'B'))).toBe(false);
    const g = kickGap(at(1.9), 'B')!;
    expect(lock.read(1.9, g)).toBe(false);
    expect(matchWords(at(1.9), 'B', g, false)).toEqual({ head: '12 ms', sub: 'Hold it there.', good: true });
    expect(lock.read(2.0, kickGap(at(2.0), 'B'))).toBe(true); // 4 beats at 120 BPM
    expect(matchWords(at(2), 'B', g, true)).toEqual({ head: 'Locked', sub: '12 ms', good: true });
    expect(lock.read(2.1, kickGap(snap({}, { position: 10.05 }), 'B'))).toBe(false);
  });

  it('points at the speed first while the sliders are apart', () => {
    const s = snap({}, { position: 10 - 0.05, tempo: 1 });
    expect(matchWords(s, 'B', kickGap(s, 'B')!, false).sub).toBe('Speed 1.0% too fast: tempo slider left.');
  });

  it('places each beat around now at the speed the deck plays', () => {
    expect(beatTimes(deck({ position: 10.1 }), 1).map((x) => Math.round(x * 1000))).toEqual([-600, -100, 400, 900]);
    expect(beatTimes(deck({ position: 10, tempo: 25 }), 0.5).map((x) => Math.round(x * 1000))).toEqual([-400, 0, 400]);
    expect(beatTimes(deck({ bpm: null }), 1)).toEqual([]);
  });
});
