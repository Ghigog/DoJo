import { describe, expect, it, vi } from 'vitest';
import { createDeckPlayer, type Shifter } from './deck';
import type { ScratchVoice } from './scratch';

// Mirrors soundtouchjs's PitchShifter: tempo is write-only (reading it gives undefined).
class FakeShifter implements Shifter {
  tempoSet = 1;
  set tempo(value: number) {
    this.tempoSet = value;
  }
  get tempo(): number {
    return undefined as unknown as number;
  }
  pitch = 1;
  timePlayed = 0;
  connected = false;
  silent = false;
  beforeBlock: ((playbackTime: number) => void) | null = null;
  constructor(readonly duration: number, readonly onEnd: () => void) {}
  set percentagePlayed(fraction: number) {
    this.timePlayed = fraction * this.duration;
  }
  get percentagePlayed() {
    return (100 * this.timePlayed) / this.duration;
  }
  startBlockAt(seconds: number) {
    this.timePlayed = seconds;
  }
  connect() {
    this.connected = true;
  }
  disconnect() {
    this.connected = false;
  }
}

const fakeParam = () => ({
  value: 1,
  cancelScheduledValues() {},
  setValueAtTime() {},
  linearRampToValueAtTime() {},
});

/** Stands in for the AudioWorklet record: follows the hand at once, the motor linearly. */
function fakeVoice(ctx: { currentTime: number }, ready = false) {
  const log: string[] = [];
  const releases: (number | undefined)[] = [];
  let pos = 0;
  let rate: number | null = null;
  let releasedAt = 0;
  const voice: ScratchVoice = {
    load: () => void log.push('load'),
    grab(p) {
      pos = p;
      rate = null;
      log.push(`grab ${p}`);
    },
    move(target, spread) {
      pos = target;
      log.push(`move ${target} ${spread}`);
    },
    push(delta, spread) {
      pos += delta;
      log.push(`push ${delta} ${spread}`);
    },
    start(p, r) {
      pos = p;
      rate = r;
      releasedAt = ctx.currentTime;
      log.push(`start ${p} ${r}`);
    },
    ready: () => ready,
    release(r, at) {
      rate = r;
      releasedAt = ctx.currentTime;
      log.push(`release ${r}`);
      releases.push(at);
    },
    position: () => pos + (rate ?? 0) * (ctx.currentTime - releasedAt),
    positionAt: (t) => (rate === null ? null : pos + rate * (t - releasedAt)),
    fadeOut: (when) => void log.push(`fadeOut ${when}`),
  };
  return { voice, log, releases };
}

function setup({ voiceReady = false } = {}) {
  const shifters: FakeShifter[] = [];
  const ctx = {
    currentTime: 0,
    sampleRate: 48000,
    createGain: () => ({ gain: fakeParam(), connect() {} }),
    decodeAudioData: async (data: ArrayBuffer) => {
      if (new Uint8Array(data)[0] !== 1) throw new Error('not audio');
      return { duration: 100, sampleRate: 48000 } as AudioBuffer;
    },
  } as unknown as AudioContext;
  const { voice, log, releases } = fakeVoice(ctx as unknown as { currentTime: number }, voiceReady);
  let clock = 0;
  const deck = createDeckPlayer(
    ctx,
    {} as AudioNode,
    (_c, b, onEnd) => {
      const s = new FakeShifter(b.duration, onEnd);
      shifters.push(s);
      return s;
    },
    () => voice,
    () => clock,
  );
  const tick = (seconds: number) => {
    clock += seconds;
  };
  return { deck, shifters, log, releases, tick, ctx: ctx as unknown as { currentTime: number } };
}

const audio = new File([new Uint8Array([1])], 'a.wav');
const text = new File([new Uint8Array([0])], 'a.txt');

describe('deck player', () => {
  // soundtouchjs reads ahead: timePlayed leads what is heard by (12000 + 4096 x tempo) frames.
  const lead = (tempo: number) => (12000 + 4096 * tempo) / 48000;

  it('moves smoothly with the audio clock while timePlayed stands still', async () => {
    const { deck, shifters, ctx } = setup();
    await deck.load(audio);
    deck.seek(10);
    deck.play();
    expect(deck.getPosition()).toBe(10); // anchors at the seek point
    const seen: number[] = [];
    for (let i = 1; i <= 30; i++) {
      ctx.currentTime = i / 60; // half a second of 60 fps frames
      // soundtouch's lumps: a 16384-frame jump every fourth 4096-frame buffer.
      shifters[0].timePlayed = 10 + Math.ceil(i / 22) * (16384 / 48000);
      seen.push(deck.getPosition());
    }
    for (let i = 1; i < seen.length; i++) {
      const step = seen[i] - seen[i - 1];
      expect(step).toBeGreaterThan(0.012); // every frame moves, about 1/60 s
      expect(step).toBeLessThan(0.022);
    }
    expect(seen[seen.length - 1]).toBeCloseTo(10.5, 1);
  });

  it('eases toward what soundtouch has played, minus its read-ahead', async () => {
    const { deck, shifters, ctx } = setup();
    await deck.load(audio);
    deck.seek(10);
    deck.play();
    deck.getPosition();
    for (let i = 1; i <= 60 * 30; i++) {
      ctx.currentTime = i / 60;
      shifters[0].timePlayed = 10 + i / 60 + lead(1) + 0.3; // drifted 0.3 s ahead
      deck.getPosition();
    }
    expect(deck.getPosition()).toBeCloseTo(10 + 30 + 0.3, 2);
  });

  it('follows the tempo without a jump when it changes', async () => {
    const { deck, shifters, ctx } = setup();
    await deck.load(audio);
    deck.seek(10);
    deck.play();
    deck.getPosition();
    ctx.currentTime = 0.1;
    shifters[0].timePlayed = 10.1 + lead(1);
    const before = deck.getPosition();
    deck.setTempo(8);
    expect(deck.getPosition()).toBeCloseTo(before, 6);
    ctx.currentTime = 0.2;
    shifters[0].timePlayed = 10.1 + 0.1 * shifters[0].tempoSet + lead(shifters[0].tempoSet);
    expect(deck.getPosition()).toBeCloseTo(before + 0.1 * shifters[0].tempoSet, 3);
  });

  it('never reports NaN while playing, though the shifter tempo cannot be read back', async () => {
    const { deck, shifters, ctx } = setup();
    await deck.load(audio);
    deck.play();
    shifters[0].timePlayed = 10;
    deck.getPosition();
    ctx.currentTime = 0.02;
    expect(Number.isFinite(deck.getPosition())).toBe(true);
  });

  it('holds still while paused, resumes from there, and reports the seek point after a seek', async () => {
    const { deck, shifters, ctx } = setup();
    await deck.load(audio);
    deck.seek(10);
    deck.play();
    deck.getPosition();
    ctx.currentTime = 0.05;
    shifters[0].timePlayed = 10.05 + lead(1);
    deck.pause();
    const held = deck.getPosition();
    expect(held).toBeCloseTo(10.05, 3);
    ctx.currentTime = 2;
    expect(deck.getPosition()).toBe(held);
    deck.play();
    ctx.currentTime = 2.1;
    expect(deck.getPosition()).toBeCloseTo(held + 0.1, 2);
    deck.seek(30);
    shifters[0].timePlayed = 30;
    ctx.currentTime = 2.3;
    expect(deck.getPosition()).toBe(30);
  });

  it('starts a newly loaded track at 0:00, even if the old one was playing mid-track', async () => {
    const { deck, shifters, ctx } = setup();
    await deck.load(audio);
    deck.seek(50);
    deck.play();
    deck.getPosition();
    ctx.currentTime = 0.5;
    shifters[0].timePlayed = 50.5 + lead(1);
    expect(deck.getPosition()).toBeGreaterThan(50);
    await deck.load(audio);
    expect(deck.getPosition()).toBe(0);
    deck.setCue();
    expect(deck.getCuePoint()).toBe(0);
    deck.play();
    expect(deck.getPosition()).toBe(0);
    ctx.currentTime = 0.6;
    expect(deck.getPosition()).toBeCloseTo(0.1, 2);
  });

  it('tells listeners when a paused deck sets a new cue', async () => {
    const { deck } = setup();
    await deck.load(audio);
    deck.seek(42);
    const heard = vi.fn();
    deck.onChange(heard);
    deck.setCue();
    expect(deck.getCuePoint()).toBe(42);
    expect(heard).toHaveBeenCalled();
  });

  it('set cue marks the playhead without playing or pausing', async () => {
    const { deck, shifters } = setup();
    await deck.load(audio);
    deck.seek(42);
    deck.setCue();
    expect(deck.getCuePoint()).toBe(42);
    expect(deck.state).toBe('ready');
    expect(shifters[0].connected).toBe(false);
    deck.play();
    deck.seek(70);
    deck.setCue();
    expect(deck.getCuePoint()).toBe(70);
    expect(deck.state).toBe('playing');
    expect(shifters[0].connected).toBe(true);
  });

  it('maps tempo without touching pitch', async () => {
    const { deck, shifters } = setup();
    await deck.load(audio);
    deck.setTempo(8);
    expect(shifters[0].tempoSet).toBeCloseTo(1.08);
    expect(shifters[0].pitch).toBe(1);
    deck.setTempo(30);
    expect(shifters[0].tempoSet).toBeCloseTo(1.2);
    deck.setTempo(0);
    expect(shifters[0].tempoSet).toBe(1);
  });

  it('pauses at the end of the track', async () => {
    const { deck, shifters } = setup();
    await deck.load(audio);
    deck.play();
    shifters[0].onEnd();
    expect(deck.state).toBe('ready');
    expect(shifters[0].connected).toBe(false);
  });

  it('play on a finished track starts it again from 0:00, even with the heard clock behind', async () => {
    const { deck, shifters, ctx } = setup();
    await deck.load(audio);
    const s = shifters[0] as FakeShifter & { heardAt?: (t: number) => number | null };
    let heard = 99.8; // the last blocks are still on their way out
    s.heardAt = () => heard;
    deck.seek(90);
    deck.play();
    ctx.currentTime = 10;
    s.timePlayed = 100;
    s.onEnd();
    expect(deck.state).toBe('ready');
    expect(deck.getPosition()).toBe(100);
    heard = 0;
    deck.play();
    expect(deck.state).toBe('playing');
    expect(deck.getPosition()).toBe(0);
  });

  it('errors on a non-audio file and recovers on the next load', async () => {
    const { deck } = setup();
    await deck.load(audio);
    await deck.load(text);
    expect(deck.state).toBe('error');
    expect(deck.getBuffer()).toBeNull();
    await deck.load(audio);
    expect(deck.state).toBe('ready');
  });

  it('jump to cue moves to the cue point and keeps playing', async () => {
    const { deck, shifters } = setup();
    await deck.load(audio);
    deck.seek(12);
    deck.setCue();
    deck.play();
    deck.seek(40);
    deck.jumpToCue();
    expect(deck.getPosition()).toBe(12);
    expect(deck.state).toBe('playing');
    expect(shifters[0].connected).toBe(true);
  });

  it('jump to cue while paused stays paused, and goes to 0:00 with no cue set', async () => {
    const { deck, shifters } = setup();
    await deck.load(audio);
    deck.seek(40);
    deck.jumpToCue();
    expect(deck.getPosition()).toBe(0);
    expect(deck.state).toBe('ready');
    expect(shifters[0].connected).toBe(false);
  });

  it('nudge multiplies the slider tempo and restores it exactly', async () => {
    const { deck, shifters } = setup();
    await deck.load(audio);
    deck.setTempo(2);
    deck.setNudge(3);
    expect(shifters[0].tempoSet).toBeCloseTo(1.02 * 1.03);
    deck.setTempo(8);
    expect(shifters[0].tempoSet).toBeCloseTo(1.08 * 1.03);
    deck.setTempo(2);
    deck.setNudge(0);
    expect(shifters[0].tempoSet).toBe(1.02);
  });

  it('scratching while playing silences the stretcher and moves the record by hand', async () => {
    const { deck, shifters, log } = setup();
    await deck.load(audio);
    deck.seek(30);
    deck.play();
    deck.scratch(-0.5);
    expect(shifters[0].silent).toBe(true);
    expect(shifters[0].connected).toBe(true); // kept running, so it can take over at once
    expect(log).toEqual(['load', 'grab 30', 'move 29.5 0.03']);
    expect(deck.getPosition()).toBe(29.5);
  });

  it('spreads each move over the gap since the last one, within limits', async () => {
    const { deck, log, tick } = setup();
    await deck.load(audio);
    deck.seek(10);
    deck.scratch(0.1);
    tick(0.016);
    deck.scratch(0.1);
    tick(1);
    deck.scratch(0.1);
    tick(0.001);
    deck.scratch(0.1);
    const spreads = log.filter((l) => l.startsWith('move')).map((l) => Number(l.split(' ')[2]));
    expect(spreads[0]).toBe(0.03);
    expect(spreads[1]).toBeCloseTo(0.016);
    expect(spreads[2]).toBe(0.1);
    expect(spreads[3]).toBe(0.008);
  });

  it('lets go as of a moment ago when the hand left a while back (a trackpad coast told apart late)', async () => {
    const { deck, releases, ctx } = setup();
    await deck.load(audio);
    deck.seek(30);
    deck.play();
    deck.scratch(-0.5);
    ctx.currentTime = 2;
    deck.endScratch();
    deck.scratch(-0.5);
    deck.endScratch(0.1);
    expect(releases.at(-2)).toBeCloseTo(2);
    expect(releases.at(-1)).toBeCloseTo(1.9);
  });

  it('lets go into the motor at once and hands over to the stretcher on its next block', async () => {
    const { deck, shifters, log, ctx } = setup();
    await deck.load(audio);
    deck.setTempo(4);
    deck.seek(30);
    deck.play();
    deck.scratch(-0.5);
    deck.endScratch();
    expect(log.at(-1)).toBe('release 1.04');
    expect(deck.state).toBe('playing');
    // Until the stretcher's next block the record plays on at tempo.
    ctx.currentTime = 0.05;
    expect(deck.getPosition()).toBeCloseTo(29.5 + 0.05 * 1.04);
    expect(shifters[0].silent).toBe(true);
    // The next block will be heard at 0.1 s: start it where the record will be then.
    shifters[0].beforeBlock!(0.1);
    expect(shifters[0].silent).toBe(false);
    expect(shifters[0].beforeBlock).toBeNull();
    const heard = 29.5 + 0.1 * 1.04;
    expect(shifters[0].timePlayed).toBeCloseTo(heard, 6);
    expect(log.at(-1)).toBe('fadeOut 0.10400000000000001');
    ctx.currentTime = 0.2;
    shifters[0].timePlayed += 16384 / 48000; // soundtouch's first read-ahead
    expect(deck.getPosition()).toBeCloseTo(heard + 0.1 * 1.04, 2);
  });

  it('pushes a playing record on without stopping it, then hands back to the stretcher', async () => {
    const { deck, shifters, log, ctx } = setup({ voiceReady: true });
    await deck.load(audio);
    deck.seek(30);
    deck.play();
    shifters[0].beforeBlock!(0); // the stretcher has taken over from the Play's record
    ctx.currentTime = 0.5;
    const from = deck.getPosition();
    deck.push(0.02);
    deck.push(0.01);
    expect(log.some((l) => l.startsWith('grab'))).toBe(false);
    expect(log.filter((l) => l.startsWith('push'))).toHaveLength(2);
    expect(shifters[0].silent).toBe(true);
    expect(deck.state).toBe('playing');
    // The record turned on at tempo the whole time, the pushes on top.
    ctx.currentTime = 0.6;
    expect(deck.getPosition()).toBeCloseTo(from + 0.1 + 0.03, 6);
    deck.endPush();
    shifters[0].beforeBlock!(0.7);
    expect(shifters[0].silent).toBe(false);
    expect(shifters[0].timePlayed).toBeCloseTo(from + 0.2 + 0.03, 6);
  });

  it('a push on a paused deck does nothing (the disc scratches it instead)', async () => {
    const { deck, log } = setup({ voiceReady: true });
    await deck.load(audio);
    deck.push(0.1);
    expect(log.some((l) => l.startsWith('push') || l.startsWith('start'))).toBe(false);
  });

  it('scratching a paused deck moves the playhead and stays paused', async () => {
    const { deck, shifters, log } = setup();
    await deck.load(audio);
    deck.seek(10);
    deck.scratch(0.3);
    deck.endScratch();
    expect(log).toContain('release 0');
    expect(deck.getPosition()).toBeCloseTo(10.3);
    expect(shifters[0].timePlayed).toBeCloseTo(10.3);
    expect(shifters[0].connected).toBe(false);
    expect(shifters[0].silent).toBe(false);
    expect(deck.state).toBe('ready');
  });

  it('pressing pause mid-scratch drops the record where it is', async () => {
    const { deck, shifters } = setup();
    await deck.load(audio);
    deck.seek(20);
    deck.play();
    deck.scratch(1);
    deck.pause();
    expect(shifters[0].silent).toBe(false);
    expect(shifters[0].connected).toBe(false);
    expect(deck.getPosition()).toBeCloseTo(21);
    deck.endScratch(); // the hand lifting later changes nothing
    expect(deck.state).toBe('ready');
  });

  it('clamps the scratch position at 0', async () => {
    const { deck, log } = setup();
    await deck.load(audio);
    deck.seek(0.2);
    deck.scratch(-1);
    expect(deck.getPosition()).toBe(0);
    expect(log.at(-1)).toBe('move 0 0.03');
  });

  it('starts from the record at once, at tempo, then hands over to the stretcher', async () => {
    const { deck, shifters, log, ctx } = setup({ voiceReady: true });
    await deck.load(audio);
    deck.setTempo(4);
    deck.seek(12);
    deck.setCue();
    deck.play();
    const s = shifters[0];
    expect(log).toContain('start 12 1.04');
    // The stretcher's first block is ~190 ms away: it stays silent until it takes over.
    expect(s.silent).toBe(true);
    expect(s.beforeBlock).not.toBeNull();
    ctx.currentTime = 0.1;
    expect(deck.getPosition()).toBeCloseTo(12 + 0.1 * 1.04, 6); // heard from the record
    s.beforeBlock!(0.19);
    expect(s.silent).toBe(false);
    expect(s.beforeBlock).toBeNull();
    // Aligned to where the record is when that block plays.
    expect(s.timePlayed).toBeCloseTo(12 + 0.19 * 1.04, 6);
  });

  it('starts without the record when it is not ready', async () => {
    const { deck, shifters, log } = setup();
    await deck.load(audio);
    deck.play();
    expect(log.some((l) => l.startsWith('start'))).toBe(false);
    expect(shifters[0].silent).toBe(false);
  });

  it('resuming after a pause starts from the record where it stopped', async () => {
    const { deck, log, ctx } = setup({ voiceReady: true });
    await deck.load(audio);
    deck.seek(20);
    deck.pause();
    deck.play();
    ctx.currentTime = 0.5;
    deck.pause();
    const held = deck.getPosition();
    expect(held).toBeCloseTo(20.5, 6);
    deck.play();
    expect(log[log.length - 1]).toBe(`start ${held} 1`);
  });

  it('follows the stretcher heard clock when it has one', async () => {
    const { deck, shifters, ctx } = setup();
    await deck.load(audio);
    const s = shifters[0] as FakeShifter & { heardAt?: (t: number) => number | null };
    let heard: number | null = null;
    s.heardAt = () => heard;
    deck.seek(8);
    deck.play();
    ctx.currentTime = 0.1;
    // Nothing heard yet: the deck still sounds where it was.
    expect(deck.getPosition()).toBe(8);
    heard = 8.02;
    expect(deck.getPosition()).toBe(8.02);
    deck.pause();
    expect(deck.getPosition()).toBe(8.02);
  });
});
