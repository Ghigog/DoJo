import { describe, expect, it, vi } from 'vitest';
import type { DeckPlayer } from '../../audio/deck/deck';
import type { MixerState } from '../../audio/mixer/mixer';
import { snapshotOf, startSampler, tapMixer, tapPlayer, type SamplerSources } from './sampler';

function fakePlayer(): DeckPlayer {
  const p = {
    state: 'ready',
    load: vi.fn(async () => {}),
    play: vi.fn(() => (p.state = 'playing')),
    pause: vi.fn(),
    setCue: vi.fn(),
    jumpToCue: vi.fn(),
    seek: vi.fn(),
    setTempo: vi.fn(),
    setNudge: vi.fn(),
    scratch: vi.fn(),
    endScratch: vi.fn(),
    getPosition: () => 12,
    getDuration: () => 200,
    getCuePoint: () => 4,
    getBuffer: () => null,
    onChange: () => () => {},
  };
  return p as unknown as DeckPlayer;
}

const mixState = (): MixerState => ({
  crossfader: -0.5,
  channels: {
    A: { volume: 0.8, eq: { low: -1, mid: 0, high: 0.2 }, cue: false },
    B: { volume: 1, eq: { low: 0, mid: 0, high: 0 }, cue: false },
  },
  main: 1,
  phones: 1,
});

function sources(): SamplerSources {
  const deck = (bpm: number | null) => ({ getBpm: () => bpm, getBeatOffset: () => 0.25, getTempoPercent: () => 2, getKey: () => '8A' });
  const player = (nudge: number) => ({ state: 'playing' as const, getPosition: () => 30, getCuePoint: () => 1, getDuration: () => 200, getNudge: () => nudge });
  return {
    players: { A: player(3), B: { ...player(0), state: 'ready' } },
    decks: { A: deck(124), B: deck(null) },
    mixer: { getState: mixState, getLevel: () => 0.4 },
  };
}

describe('trick sampler', () => {
  it('reads the decks, players and mixer into one snapshot, nudge on top of the tempo', () => {
    const s = snapshotOf(sources(), 7);
    expect(s).toMatchObject({ t: 7, crossfader: -0.5, level: 0.4 });
    expect(s.decks.A).toEqual({
      playing: true, position: 30, duration: 200, cue: 1, bpm: 124, beatOffset: 0.25, tempo: 5, nudge: 3, key: '8A',
      volume: 0.8, eq: { low: -1, mid: 0, high: 0.2 },
    });
    expect(s.decks.B).toMatchObject({ playing: false, bpm: null, tempo: 2, volume: 1 });
  });

  it('reads a playing deck back by the output latency, at its tempo, so beats are judged as heard', () => {
    const s = snapshotOf({ ...sources(), latency: () => 0.1 }, 7);
    expect(s.decks.A.position).toBeCloseTo(30 - 0.1 * 1.05); // tempo 2% + nudge 3%
    expect(s.decks.B.position).toBe(30); // paused: where it stands
  });

  it('taps a player: load, play, scratch and let-go reach the engine, and the nudge is kept', () => {
    const player = fakePlayer();
    const play = player.play;
    const note = vi.fn();
    const sampled = tapPlayer(player, 'B', note, () => 9);
    void player.load(new File([], 'x'));
    player.play();
    player.play(); // already playing: no second play
    player.scratch(-0.4);
    player.endScratch();
    player.setNudge(-3);
    expect(play).toHaveBeenCalledTimes(2);
    expect(note.mock.calls.map((c) => c[0])).toEqual([
      { t: 9, deck: 'B', type: 'load' },
      { t: 9, deck: 'B', type: 'play' },
      { t: 9, deck: 'B', type: 'scratch', delta: -0.4 },
      { t: 9, deck: 'B', type: 'scratch-end' },
      { t: 9, deck: 'B', type: 'nudge' },
    ]);
    expect(sampled.getNudge()).toBe(-3);
    expect(sampled.state).toBe('playing');
    expect(sampled.getCuePoint()).toBe(4);
  });

  it('samples about 30 times a second from animation frames, and stops', () => {
    let t = 0;
    let queued: (() => void) | null = null;
    const sample = vi.fn();
    const stop = startSampler({ sample }, sources(), () => t, (cb) => ((queued = cb), 1), () => (queued = null));
    for (let i = 0; i < 60; i++) {
      t += 1 / 60;
      queued!();
    }
    expect(sample.mock.calls.length).toBeGreaterThanOrEqual(29);
    expect(sample.mock.calls.length).toBeLessThanOrEqual(31);
    stop();
    expect(queued).toBeNull();
  });

  it('samples a jump of the mixer right before and right after it, at the moment it happens', () => {
    let t = 10;
    const sample = vi.fn();
    const sampler = startSampler({ sample }, sources(), () => t, () => 1, () => {});
    const state = mixState();
    const vol = vi.fn((v: number) => (state.channels.A.volume = v));
    const ch = { setVolume: vol, setEq: vi.fn(), setCue: vi.fn(), input: null as never };
    const other = { setVolume: vi.fn(), setEq: vi.fn(), setCue: vi.fn(), input: null as never };
    const mixer = {
      getState: () => state,
      setCrossfader: vi.fn((x: number) => (state.crossfader = x)),
      channel: (id: string) => (id === 'A' ? ch : other),
    };
    tapMixer(mixer as never, sampler.around);
    mixer.setCrossfader(1); // -0.5 → 1: a snap
    expect(sample).toHaveBeenCalledTimes(2);
    expect(sample.mock.calls[0][0].crossfader).toBe(-0.5);
    expect(sample.mock.calls[1][0].t).toBeCloseTo(10.0005, 6);
    t = 11;
    mixer.setCrossfader(0.9); // a small step: left to the regular samples
    expect(sample).toHaveBeenCalledTimes(2);
    ch.setVolume(0);
    expect(vol).toHaveBeenCalledWith(0);
    expect(sample).toHaveBeenCalledTimes(4);
  });
});
