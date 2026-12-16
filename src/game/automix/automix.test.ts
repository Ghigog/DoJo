import { describe, expect, it } from 'vitest';
import type { KeyControl } from '../../app/glide';
import { beatAt, type DeckId, type DeckSnap, type Snapshot } from '../tricks/signals';
import { createAutoMix, type AutoMixView } from './automix';
import type { Part, TrackChoice } from './plan';

const STEP = 1 / 30;

interface SimTrack extends TrackChoice {
  bpm: number;
  offset: number;
  duration: number;
}

/** Two decks and a mixer, played forward in time, that the coach's hands move. */
function sim(tracks: SimTrack[], { random = () => 0.3, offsetMs = 0 } = {}) {
  let t = 0;
  const timers: { at: number; fn: () => void }[] = [];
  const deck = () => ({ track: null as SimTrack | null, loadAt: Infinity, playing: false, position: 0, tempo: 0, nudge: 0 });
  const decks: Record<DeckId, ReturnType<typeof deck>> = { A: deck(), B: deck() };
  const pending: Record<DeckId, SimTrack | null> = { A: null, B: null };
  const value: Record<string, number> = { crossfader: 0 };
  for (const d of ['A', 'B']) for (const p of ['fader', 'high', 'mid', 'low']) value[`${d}:${p}`] = p === 'fader' ? 0.8 : 0;
  const control = (key: string): KeyControl => ({
    min: -1, max: 1, stops: [],
    getValue: () => value[key],
    setValue: (v) => { value[key] = v; },
    setHeld: () => {},
    jump: (v) => { value[key] = v; },
  });
  const views: AutoMixView[] = [];
  const nudges: number[] = [];
  const auto = createAutoMix({
    random,
    onChange: (v) => views.push(v),
    hands: {
      tracks: () => tracks,
      load: (d, id) => {
        pending[d] = tracks.find((x) => x.id === id)!;
        decks[d].playing = false;
        auto.note({ t, deck: d, type: 'load' });
        decks[d].track = null; // the old BPM goes while the new one is read
        decks[d].loadAt = t + 1.5;
      },
      control: (part: Part, d) => control(part === 'crossfader' ? 'crossfader' : `${d}:${part}`),
      togglePlay: (d) => {
        // A press starts the record where it's heard, `offsetMs` off (a hand is never exact).
        if (!decks[d].playing) decks[d].position += offsetMs / 1000;
        decks[d].playing = !decks[d].playing;
      },
      cueAt: (d, s) => { decks[d].position = s; },
      setTempo: (d, p) => { decks[d].tempo = Math.round(p * 10) / 10; },
      nudge: (d, dir) => { decks[d].nudge = dir * 3; nudges.push(dir); },
      later: (ms, fn) => void timers.push({ at: t + ms / 1000, fn }),
    },
  });
  const snapDeck = (d: DeckId): DeckSnap => {
    const x = decks[d];
    return {
      playing: x.playing, position: x.position, duration: x.track?.duration ?? 0, cue: 0,
      bpm: x.track?.bpm ?? null, beatOffset: x.track?.offset ?? 0, tempo: x.tempo + x.nudge, nudge: x.nudge,
      key: x.track?.key ?? null, volume: value[`${d}:fader`],
      eq: { high: value[`${d}:high`], mid: value[`${d}:mid`], low: value[`${d}:low`] },
    };
  };
  const snap = (): Snapshot => ({ t, decks: { A: snapDeck('A'), B: snapDeck('B') }, crossfader: value.crossfader, level: 0 });
  function step() {
    t += STEP;
    for (const d of ['A', 'B'] as const) {
      const x = decks[d];
      if (pending[d] && t >= x.loadAt) {
        x.track = pending[d];
        pending[d] = null;
        x.position = 0;
        x.tempo = x.tempo || 0;
      }
      if (x.playing && x.track) {
        x.position += STEP * (1 + (x.tempo + x.nudge) / 100);
        if (x.position >= x.track.duration) x.playing = false;
      }
    }
    for (const timer of timers.filter((x) => x.at <= t)) {
      timers.splice(timers.indexOf(timer), 1);
      timer.fn();
    }
    auto.sample(snap());
  }
  return { auto, decks, value, views, nudges, snap, step, run: (seconds: number, each?: () => void) => {
    for (let i = 0; i < seconds / STEP; i++) { step(); each?.(); }
  } };
}

const track = (id: string, bpm: number, key = '8A', duration = 200): SimTrack => ({ id, title: id, bpm, key, offset: 0.25, duration });

describe('createAutoMix', () => {
  it('puts a track on, mixes the next one in on a section and lines up its kicks', () => {
    const s = sim([track('one', 120), track('two', 124), track('three', 122, '9A')], { offsetMs: 30 });
    s.auto.start();
    let worstGapMs = 0;
    let bothPlaying = 0;
    s.run(400, () => {
      const snap = s.snap();
      const a = snap.decks.A;
      const b = snap.decks.B;
      if (a.playing && b.playing) {
        bothPlaying++;
        // Once the new deck has settled (2 s in), its kicks stay on the old one's.
        if (bothPlaying > 60) {
          const d = beatAt(b)! - beatAt(a)!;
          worstGapMs = Math.max(worstGapMs, Math.abs(d - Math.round(d)) * 500);
        }
      }
    });
    expect(s.auto.isOn()).toBe(true);
    // Both decks have had a turn, and one plays now.
    expect(s.views.some((v) => v.phase === 'mixing')).toBe(true);
    expect(s.decks.A.playing || s.decks.B.playing).toBe(true);
    expect(bothPlaying).toBeGreaterThan(0);
    expect(s.nudges.some((n) => n !== 0)).toBe(true);
    expect(worstGapMs).toBeLessThan(25);
    expect(s.value.crossfader).toBeCloseTo(0);
  });

  it('starts the new track on the first beat of a section of the old one', () => {
    const s = sim([track('one', 120), track('two', 120)]);
    s.auto.start();
    let startedAt: number | null = null;
    let wasPlaying = false;
    s.run(260, () => {
      const snap = s.snap();
      const inDeck = snap.decks.B;
      if (inDeck.playing && !wasPlaying && startedAt === null) startedAt = beatAt(snap.decks.A);
      wasPlaying = inDeck.playing;
    });
    expect(startedAt).not.toBeNull();
    expect(Math.round(startedAt!) % 32).toBe(0);
    expect(Math.abs(startedAt! - Math.round(startedAt!))).toBeLessThan(0.1);
  });

  it('matches the new track’s tempo to the playing one before it starts', () => {
    const s = sim([track('one', 120), track('two', 126)]);
    s.auto.start();
    s.run(200);
    expect(s.decks.B.tempo).toBeCloseTo((120 / 126 - 1) * 100, 0);
  });

  it('lets go of everything on stop and says nothing more', () => {
    const s = sim([track('one', 120), track('two', 124)]);
    s.auto.start();
    s.run(5);
    s.auto.stop();
    const views = s.views.length;
    s.run(200);
    expect(s.auto.isOn()).toBe(false);
    expect(s.views.length).toBe(views);
    expect(s.decks.B.playing).toBe(false);
    expect(s.views.at(-1)).toEqual({ on: false, phase: 'off', line: '' });
  });

  it('says so when there is nothing to play', () => {
    const s = sim([]);
    s.auto.start();
    s.run(1);
    expect(s.views.at(-1)?.line).toBe('Load a track to start');
  });
});
