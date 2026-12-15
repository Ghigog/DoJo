import { describe, expect, it } from 'vitest';
import { createTrickEngine, type TrickEvent } from '../tricks/engine';
import type { DeckSnap, Snapshot } from '../tricks/signals';
import { LESSONS, signedPhase, beatsToPhrase, TUTORIAL } from './lessons';
import { createTutor, gateText, starsFor, STORAGE_KEY, type TutorView } from './tutor';

const BPM = 120; // a beat every 0.5 s, a bar every 2 s
const STEP = 1 / 30;

function deck(over: Partial<DeckSnap> = {}): DeckSnap {
  return {
    playing: true, position: 0, cue: 0, bpm: BPM, beatOffset: 0, tempo: 0, key: null,
    volume: 1, eq: { low: 0, mid: 0, high: 0 }, ...over,
  };
}

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

/**
 * The real engine and a tutor, driven through time like the app's sampler. The DJ presses OK on the coach's
 * cards a tick after they show (fail cards too, unless `r.ok.fail` is false), as `r.ok.on = false` turns off.
 */
function rig(lessonKeys: string[], storage = memoryStorage()) {
  const ok = { on: true, fail: false };
  const views: TutorView[] = [];
  const retries: string[] = [];
  const fresh = { n: 0 };
  const moods: string[] = [];
  const tutor = createTutor({
    onChange: (v) => views.push(v),
    onMood: (m) => moods.push(m),
    onRetry: (out) => retries.push(out),
    onNextLesson: () => (fresh.n += 1),
    storage,
    lessons: lessonKeys.map((k) => TUTORIAL.find((l) => l.key === k)!),
  });
  const events: TrickEvent[] = [];
  const engine = createTrickEngine((e) => {
    events.push(e);
    tutor.trick(e);
  });
  let t = 0;
  const state = {
    A: deck({ playing: true }),
    B: deck({ playing: false, volume: 1 }),
    crossfader: 0,
    level: 0.3,
  };
  const snap = (): Snapshot => ({
    t,
    decks: { A: { ...state.A, eq: { ...state.A.eq } }, B: { ...state.B, eq: { ...state.B.eq } } },
    crossfader: state.crossfader,
    level: state.level,
  });
  const run = (seconds: number, each?: (p: number) => void) => {
    const end = t + seconds;
    const start = t;
    while (t < end - 1e-9) {
      const card = tutor.view().card;
      if (ok.on && card && (card.kind !== 'fail' || ok.fail)) tutor.dismiss();
      t += STEP;
      state.A.position += state.A.playing ? STEP : 0;
      state.B.position += state.B.playing ? STEP : 0;
      each?.(Math.min(1, (t - start) / seconds));
      const s = snap();
      engine.sample(s);
      tutor.sample(s);
    }
  };
  const view = () => tutor.view();
  /** Runs until the coach's text contains `text`, up to `max` seconds; returns the seconds it took. */
  const until = (match: (v: TutorView) => boolean, max = 30) => {
    const start = t;
    while (!match(view()) && t - start < max) run(STEP);
    if (!match(view())) throw new Error(`Timed out at: ${view().text}`);
    return t - start;
  };
  return { tutor, engine, events, state, run, view, views, until, now: () => t, storage, retries, ok, fresh, moods };
}

describe('tutor gate', () => {
  it('asks for tracks, then for one deck playing alone', () => {
    const s: Snapshot = {
      t: 0, crossfader: 0, level: 0,
      decks: { A: deck({ bpm: null, playing: false }), B: deck({ bpm: null, playing: false }) },
    };
    expect(gateText(s, false)).toBe('Load a track on each deck to start.');
    s.decks.A = deck({ playing: false });
    expect(gateText(s, false)).toBe('Load a track on deck B.');
    s.decks.B = deck({ playing: false });
    expect(gateText(s, false)).toMatch(/Press play/);
    s.decks.A.playing = true;
    expect(gateText(s, false)).toBeNull();
    s.decks.B.playing = true;
    expect(gateText(s, false)).toMatch(/Finish this mix/);
  });

  it('waits on the intro until the tracks are in, without touching anything', () => {
    const r = rig(['swop:low']);
    r.state.A.bpm = null;
    r.tutor.start();
    r.run(6);
    expect(r.view().step).toBe(0);
    expect(r.view().hint).toMatch(/Load a track on deck A/);
    r.state.A.bpm = BPM;
    r.run(0.2);
    expect(r.view().text).toMatch(/Deck B fader down/);
  });
});

describe('tutor lesson', () => {
  it('walks a bass swap step by step, waits for OK on what must be read, and scores it', () => {
    const r = rig(['swop:low']);
    r.ok.on = false;
    r.tutor.start();
    expect(r.view().text).toBe('Swop! (Lows) Hand the bass over in one move.');
    expect(r.view().card).toEqual({
      kind: 'intro', title: 'Swop! (Lows)', term: 'EQ 1 of 1',
      text: 'Hand the bass over in one move.',
    });
    // The intro waits for OK, however long it takes.
    r.run(30);
    expect(r.view().step).toBe(0);
    r.tutor.dismiss();
    r.ok.on = true;
    r.until((v) => /Deck B fader down/.test(v.text), 0.2);

    r.state.B.volume = 0;
    r.until((v) => /Play deck B/.test(v.text));
    // B starts on A's beat grid: same BPM, so Sync is already met and passes at once.
    r.state.B.playing = true;
    r.state.B.position = r.state.A.position + 0.15; // 0.3 beats ahead
    r.until((v) => /till the kicks lock/.test(v.text));
    expect(r.view().hint).toMatch(/^Deck B 150 ms ahead: hold ,$/);
    r.state.B.position = r.state.A.position;
    r.ok.on = false;
    r.until((v) => v.tone === 'praise');
    // Praise is said, not carded: no OK, and after a bar of music the next step comes on its own.
    expect(r.view().card).toBeNull();
    expect(r.view().text).toBe('Locked.');
    r.until((v) => /Kill deck B's Low/.test(v.text), 3);
    expect(r.view().card).toBeNull();
    r.ok.on = true;

    r.state.B.eq.low = -1;
    r.until((v) => /Bring deck B in|Deck B fader up\.|Crossfader to centre/.test(v.text));
    r.state.B.volume = 1;
    r.until((v) => v.tone === 'praise');
    r.until((v) => /swap the Low from deck A/.test(v.text));
    expect(r.view().countdown).not.toBeNull();
    // The beat squares: A sits on a beat here, so its beat of the bar is lit.
    expect(r.view().pulse).toBe(Math.floor((r.state.A.position / 0.5) + 0.05) % 4);

    r.state.A.eq.low = -1;
    r.state.B.eq.low = 0;
    r.until((v) => v.tone === 'praise' && /Swop!/.test(v.text));
    r.until((v) => /Fade deck A out/.test(v.text));
    r.state.A.volume = 0;
    r.until((v) => v.tone === 'result');
    // The swap's own stars (here ★, not on a beat), and the coach's tip for the next one.
    expect(r.view().text).toBe('★☆☆ Swop! (Lows) landed. Land the swap on a beat for ★★.');
    expect(r.view().card).toMatchObject({ kind: 'result', trick: 'swop', title: '★☆☆', term: 'Swop! (Lows) landed' });
    expect(r.view().stars).toEqual([1]);
    // The bubble's head stays on the lesson just landed, not the one after it.
    expect(r.view()).toMatchObject({ lesson: 0, trick: 'swop', title: 'Swop! (Lows)' });
    r.until((v) => v.tone === 'done');
    expect(JSON.parse(r.storage.data.get(STORAGE_KEY)!).results['swop:low'].stars).toBe(1);
  });

  it('passes steps already met without a pause', () => {
    const r = rig(['swop:low']);
    r.state.B = deck({ playing: true, volume: 0, eq: { low: -1, mid: 0, high: 0 } });
    r.tutor.start();
    r.until((v) => v.step > 0);
    // Fader down, play, Sync, beats lined up and B's Low down are all met: straight to bringing B in.
    expect(r.view().text).toMatch(/Bring deck B in|Deck B fader up\.|Crossfader to centre/);
    // Nothing the DJ did just now: the coach doesn't cheer for steps that were already done.
    expect(r.moods).not.toContain('cheer');
  });

  it('lays the try out as a plan, ticks each step off and cheers when the DJ does one', () => {
    const r = rig(['swop:low']);
    r.tutor.start();
    r.until((v) => /Deck B fader down/.test(v.text), 1);
    const plan = r.view().plan!;
    expect(plan[0]).toEqual({ text: 'Deck B fader down.', state: 'now' });
    expect(plan.slice(1).every((p) => p.state === 'next')).toBe(true);
    expect(plan.map((p) => p.text)).toContain('Play deck B.');
    expect(r.moods).toEqual([]);
    r.state.B.volume = 0;
    r.until((v) => /Play deck B/.test(v.text));
    expect(r.moods).toEqual(['cheer']);
    expect(r.view().plan!.slice(0, 2).map((p) => p.state)).toEqual(['done', 'now']);
  });

  it('says what went wrong after a bail and sets the lesson up again', () => {
    const r = rig(['swop:low']);
    r.state.B = deck({ playing: true, volume: 0, eq: { low: -1, mid: 0, high: 0 } });
    r.tutor.start();
    r.until((v) => /Bring deck B in|Deck B fader up\.|Crossfader to centre/.test(v.text));
    // Both basses up together for too long: Rank!
    r.state.B.eq.low = 0;
    r.state.B.volume = 1;
    r.until((v) => v.tone === 'fix', 20);
    expect(r.view().card).toEqual({ kind: 'fail', nasty: 'rank', title: 'Rank!', term: 'Mud', text: expect.stringMatching(/Swop them/) });
    // The app restarts both tracks: deck A plays from the top, B waits silent.
    expect(r.retries).toEqual(['A']);
    // The card waits for OK, however long the DJ takes to read it.
    r.run(30);
    expect(r.view().card?.title).toBe('Rank!');
    r.tutor.dismiss();
    expect(r.view().card).toBeNull();
    // The DJ pulls B back out; the coach goes again.
    r.state.B.volume = 0;
    r.state.B.eq.low = -1;
    r.until((v) => /Let's go again/.test(v.text) || v.step > 0, 20);
    r.until((v) => /Bring deck B in|Deck B fader up\.|Crossfader to centre/.test(v.text), 20);
    r.state.B.volume = 1;
    r.until((v) => /swap the Low from deck A/.test(v.text));
    r.state.A.eq.low = -1;
    r.state.B.eq.low = 0;
    r.until((v) => /Fade deck A out/.test(v.text));
    r.state.A.volume = 0;
    r.until((v) => v.tone === 'result');
    // Second try: no first-try star.
    expect(r.view().stars[0]).toBe(1);
  });

  it('starts the by-ear lesson again when Sync is pressed', () => {
    const r = rig(['marsta']);
    r.tutor.start();
    r.state.B.volume = 0;
    r.until((v) => v.step > 1);
    r.tutor.note({ t: r.now(), deck: 'B', type: 'sync' });
    expect(r.view().tone).toBe('fix');
    expect(r.view().text).toMatch(/No Sync/);
    expect(r.view().card).toMatchObject({ nasty: 'minging', term: 'Sync pressed' });
    expect(r.retries).toEqual(['A']);
  });

  it("doesn't fail another lesson when a Marsta! lands on its own in the headphones", () => {
    const r = rig(['swop:low']);
    r.state.B = deck({ playing: false, volume: 0, eq: { low: -1, mid: 0, high: 0 } });
    r.engine.note({ t: r.now(), deck: 'B', type: 'load' });
    r.tutor.start();
    r.run(1);
    // Deck B started in line with A, matched by hand, held in the headphones: Marsta! banks on its own.
    r.state.B.playing = true;
    r.state.B.position = r.state.A.position;
    r.run(10);
    expect(r.events.some((e) => e.type === 'trick' && e.entries.some((x) => x.key === 'marsta'))).toBe(true);
    expect(r.views.some((v) => v.tone === 'fix')).toBe(false);
    expect(r.retries).toEqual([]);
    r.until((v) => /Bring deck B in|Deck B fader up\.|Crossfader to centre/.test(v.text), 20);
  });

  it('starts the by-ear lesson again on a nudge from the align step on, as it counts as a Sync', () => {
    const r = rig(['marsta']);
    r.tutor.start();
    r.state.B.volume = 0;
    r.state.B.tempo = 3; // the app detunes deck B
    r.until((v) => v.step > 1);
    // A nudge while matching the speeds is let through: the slider still has to move.
    r.tutor.note({ t: r.now(), deck: 'B', type: 'nudge' });
    expect(r.view().tone).not.toBe('fix');
    r.state.B.playing = true;
    r.state.B.position = r.state.A.position + 0.2;
    r.state.B.tempo = 0;
    r.until((v) => /record/.test(v.text), 20);
    r.tutor.note({ t: r.now(), deck: 'B', type: 'nudge' });
    expect(r.view().card).toMatchObject({ nasty: 'minging', term: 'Nudged' });
    expect(r.retries).toEqual(['A']);
  });

  it('reset starts the same lesson again from its intro, without a retry', () => {
    const r = rig(['raida', 'blenda']);
    r.tutor.start();
    r.run(6);
    expect(r.view().stepId).not.toBeNull();
    r.tutor.reset();
    expect(r.view().lesson).toBe(0);
    expect(r.view().stepId).toBeNull();
    expect(r.view().text).toMatch(/^Raida!/);
    // The app pauses both decks at the top: the quiet that follows is not a bail.
    r.state.A.playing = false;
    r.state.A.position = 0;
    r.run(4);
    expect(r.retries).toEqual([]);
    expect(r.view().lesson).toBe(0);
    expect(r.view().stepId).toBeNull();
    expect(r.view().hint).toMatch(/Press play/);
  });

  it('teaches one group from the picker: from its first lesson short of ★★★, and stops at the group\'s end', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ lesson: 0, results: { raida: { key: 'raida', tries: 1, landed: true, mods: [], stars: 3 } } }));
    const r = rig(['raida', 'blenda', 'swop:low'], storage);
    expect(r.tutor.progress().map((p) => [p.key, p.group, p.stars])).toEqual([
      ['raida', 'fade', 3], ['blenda', 'fade', null], ['swop:low', 'eq', null],
    ]);
    r.tutor.startGroup('fade');
    expect(r.view()).toMatchObject({ title: 'Blenda!', group: 'fade' });
    expect(r.view().card?.term).toBe('Fade 2 of 2');
    // Skipping the group's last lesson ends the group instead of moving on to the EQ lesson.
    r.run(0.1);
    r.tutor.skip();
    expect(r.view().tone).toBe('done');
    expect(r.view().text).toMatch(/^That's the Fade lesson\. 3 of 6 stars/);
    // A trick picked on the card starts there.
    r.tutor.startGroup('fade', 0);
    expect(r.view().title).toBe('Raida!');
  });

  it('carries on at the next lesson not done yet, past one landed short of ★★★', () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ lesson: 0, results: { raida: { key: 'raida', tries: 1, landed: true, mods: [], stars: 1 } } }));
    const r = rig(['raida', 'blenda'], storage);
    r.tutor.startGroup('fade');
    expect(r.view().title).toBe('Blenda!');
    // Once every lesson has stars, it goes back to the first short of ★★★.
    storage.setItem(STORAGE_KEY, JSON.stringify({ lesson: 0, results: {
      raida: { key: 'raida', tries: 1, landed: true, mods: [], stars: 3 },
      blenda: { key: 'blenda', tries: 1, landed: true, mods: [], stars: 2 },
    } }));
    const again = rig(['raida', 'blenda'], storage);
    again.tutor.startGroup('fade');
    expect(again.view().title).toBe('Blenda!');
  });

  it('skips a lesson unscored and resumes where it stopped', () => {
    const storage = memoryStorage();
    const r = rig(['raida', 'blenda'], storage);
    r.tutor.start();
    r.run(0.1);
    r.tutor.skip();
    expect(r.view().lesson).toBe(1);
    expect(r.view().stars).toEqual([null, null]);
    // The next lesson starts clean: the app puts the EQs and FX back.
    expect(r.fresh.n).toBe(1);
    r.tutor.stop();
    expect(r.view().on).toBe(false);
    const again = rig(['raida', 'blenda'], storage);
    again.tutor.start();
    expect(again.view().title).toBe('Blenda!');
  });

  it('puts the knobs back when the next lesson opens after a landed one, not after the last', () => {
    const r = rig(['swop:low', 'drop']);
    r.tutor.start();
    r.state.B.volume = 0;
    r.until((v) => /Play deck B/.test(v.text));
    r.state.B.playing = true;
    r.state.B.position = r.state.A.position;
    r.until((v) => /Kill deck B's Low/.test(v.text));
    r.state.B.eq.low = -1;
    r.until((v) => /Bring deck B in|Deck B fader up\.|Crossfader to centre/.test(v.text));
    r.state.B.volume = 1;
    r.until((v) => /swap the Low from deck A/.test(v.text));
    r.state.A.eq.low = -1;
    r.state.B.eq.low = 0;
    r.until((v) => /Fade deck A out/.test(v.text));
    expect(r.fresh.n).toBe(0);
    r.state.A.volume = 0;
    r.until((v) => v.lesson === 1 && v.card?.kind === 'intro');
    expect(r.fresh.n).toBe(1);
    r.tutor.skip();
    expect(r.view().tone).toBe('done');
    expect(r.fresh.n).toBe(1);
  });

  it('marks a skipped lesson and jumps back to it', () => {
    const storage = memoryStorage();
    const r = rig(['raida', 'blenda'], storage);
    r.tutor.start();
    r.run(0.1);
    r.tutor.skip();
    expect(r.view().skipped).toEqual([true, false]);
    r.tutor.goTo(0);
    expect(r.view().lesson).toBe(0);
    expect(r.view().card?.kind).toBe('intro');
    const again = rig(['raida', 'blenda'], storage);
    expect(again.view().skipped).toEqual([true, false]);
  });
});

describe('lesson helpers', () => {
  it('reads which way the incoming deck is off', () => {
    expect(signedPhase(deck({ position: 10 }), deck({ position: 10.1 }))).toBeCloseTo(0.2);
    expect(signedPhase(deck({ position: 10 }), deck({ position: 9.9 }))).toBeCloseTo(-0.2);
    expect(signedPhase(deck(), deck({ bpm: null }))).toBeNull();
  });

  it('counts the beats to the next phrase', () => {
    expect(beatsToPhrase(deck({ position: 0.1 }))).toBe(32);
    expect(beatsToPhrase(deck({ position: 15.0 }))).toBe(2);
    expect(beatsToPhrase(deck({ position: 15.6 }))).toBe(1);
  });

  it('scores a lesson with the stars its trick landed with, gold counting 3', () => {
    expect(starsFor(false, 3)).toBe(0);
    expect(starsFor(true, 0)).toBe(1);
    expect(starsFor(true, 2)).toBe(2);
    expect(starsFor(true, 'gold')).toBe(3);
  });

  it('has one lesson per trick, in the design doc order', () => {
    expect(LESSONS.map((l) => l.trick)).toEqual([
      'raida', 'blenda', 'swop', 'drop', 'kat', 'wosha', 'marsta', 'backwud', 'chop', 'scratcha', 'dabbul',
    ]);
  });
});

describe('tutor going back a step', () => {
  /** A bass swap set up to the Low kill: B playing, synced and locked, fader down. */
  function setUp() {
    const r = rig(['swop:low']);
    r.tutor.start();
    r.state.B.volume = 0;
    r.until((v) => /Play deck B/.test(v.text));
    r.state.B.playing = true;
    r.state.B.position = r.state.A.position;
    r.until((v) => /Kill deck B's Low/.test(v.text));
    return r;
  }

  it('goes back to Play when the incoming track is stopped, then flows forward again', () => {
    const r = setUp();
    r.state.B.playing = false;
    r.run(0.1);
    expect(r.view().stepId).toBe('play-in');
    expect(r.view().text).toMatch(/^Deck B stopped\. Play deck B/);
    expect(r.view().tone).toBe('fix');
    r.state.B.playing = true;
    r.state.B.position = r.state.A.position;
    r.until((v) => v.stepId === 'kill-in-low');
    expect(r.view().text).toMatch(/^Kill deck B's Low/);
    expect(r.view().tone).toBe('say');
  });

  it('says praise in front of the next step once the mix is live, with no pause', () => {
    const r = rig(['swop:low']);
    r.tutor.start();
    r.state.B.volume = 0;
    r.until((v) => /Play deck B/.test(v.text));
    r.state.B.playing = true;
    r.state.B.position = r.state.A.position;
    r.until((v) => /Kill deck B's Low/.test(v.text));
    r.state.B.eq.low = -1;
    r.until((v) => /Bring deck B in|Deck B fader up\.|Crossfader to centre/.test(v.text));
    r.state.B.volume = 1;
    r.until((v) => /swap the Low from deck A/.test(v.text));
    // Straight on, with the praise in front of it.
    expect(r.view().text).toMatch(/^Both in\. On the count, swap the Low/);
    expect(r.view().card).toBeNull();
  });

  it('goes back when a step comes undone while the music breathes', () => {
    const r = rig(['swop:low']);
    r.tutor.start();
    r.state.B.volume = 0;
    r.until((v) => /Play deck B/.test(v.text));
    r.ok.on = false;
    r.state.B.playing = true;
    r.state.B.position = r.state.A.position + 0.15;
    r.until((v) => /till the kicks lock/.test(v.text));
    r.state.B.position = r.state.A.position;
    r.until((v) => v.tone === 'praise');
    r.state.B.playing = false;
    r.run(0.1);
    expect(r.view().card).toBeNull();
    expect(r.view().stepId).toBe('play-in');
  });

  it('goes back to the fader when it comes up before deck B plays', () => {
    const r = rig(['swop:low']);
    r.tutor.start();
    r.state.B.volume = 0;
    r.until((v) => /Play deck B/.test(v.text));
    r.state.B.volume = 1;
    r.run(0.1);
    expect(r.view().stepId).toBe('fader-down');
    expect(r.view().text).toMatch(/fader came up\. Deck B fader down/);
  });

  it('goes back to Sync when the tempo is moved off', () => {
    const r = setUp();
    r.state.B.tempo = 5;
    r.run(0.1);
    expect(r.view().stepId).toBe('sync');
    expect(r.view().text).toMatch(/^Deck B's tempo moved\./);
  });

  it('waits when the playing deck is stopped, and carries on from the same step', () => {
    const r = setUp();
    r.state.A.playing = false;
    r.run(0.1);
    expect(r.view().text).toBe('Deck A stopped. Press play on deck A to carry on.');
    r.state.A.playing = true;
    r.state.B.position = r.state.A.position;
    r.run(0.1);
    expect(r.view().stepId).toBe('kill-in-low');
  });

  it("doesn't go back for what a later step undoes on purpose", () => {
    const r = setUp();
    r.state.B.eq.low = -1;
    r.until((v) => /Bring deck B in|Deck B fader up\.|Crossfader to centre/.test(v.text));
    r.state.B.volume = 1;
    r.until((v) => /swap the Low from deck A/.test(v.text));
    expect(r.view().stepId).toBe('do-swop:low');
  });
});
