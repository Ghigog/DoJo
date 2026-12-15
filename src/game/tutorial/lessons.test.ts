import { describe, expect, it } from 'vitest';
import { createTrickEngine } from '../tricks/engine';
import type { ControlEvent, DeckSnap, Snapshot } from '../tricks/signals';
import { matchHint, TUTORIAL, type Ctx } from './lessons';
import { createTutor, type TutorView } from './tutor';

/**
 * Every lesson can be finished: a scripted DJ follows the coach's steps (by step id) through the real
 * trick engine, and each lesson must land with its trick.
 */

const BPM = 120;
const STEP = 1 / 30;
const BEAT = 0.5;

const deck = (over: Partial<DeckSnap> = {}): DeckSnap => ({
  playing: true, position: 0, cue: 0, bpm: BPM, beatOffset: 0, tempo: 0, key: null,
  volume: 1, eq: { low: 0, mid: 0, high: 0 }, ...over,
});

type Kit = { st: { crossfader: number; B: DeckSnap; selected: 'A' | 'B' }; o: DeckSnap; note: (e: { deck: 'A' | 'B'; type: ControlEvent['type']; delta?: number }) => void; hint: () => string | null; say: () => string; view: () => TutorView; run: (seconds: number, each?: (p: number) => void) => void; waitBeat: () => void; tick: () => void };

/** Trick keys the engine awarded in the last play-through. */
const landedKeys: string[] = [];
/** Step ids the coach opened in the last play-through, in order. */
const visited: string[] = [];

/** Plays a lesson through. With `scripts`, those steps are played that way, and the first miss is returned. */
function playThrough(key: string, scripts: Record<string, (k: Kit) => void> = {}, storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  landedKeys.length = 0;
  visited.length = 0;
  // The app's side of a step's `act`: the coach detunes the incoming deck like a hand move on its slider.
  const tutor = createTutor({
    lessons: TUTORIAL.filter((l) => l.key === key),
    storage,
    onAct: (act, side) => {
      if (act !== 'detune-in') return;
      st[side].tempo = 5;
      note({ deck: side, type: 'tempo' });
    },
  });
  const engine = createTrickEngine((e) => {
    if (e.type === 'trick') landedKeys.push(...e.entries.map((x) => x.key));
    tutor.trick(e);
  });
  // As the app runs a lesson: practice, with the lesson's own engine rules.
  const lesson = TUTORIAL.find((l) => l.key === key);
  engine.setPractice(true);
  engine.setMudOk(!!lesson?.mudOk);
  engine.setSoloMarsta(!!lesson?.soloMarsta);
  let t = 0;
  const st = { A: deck(), B: deck({ playing: false }), crossfader: 0, level: 0.3, selected: 'A' as 'A' | 'B' };
  const snap = (): Snapshot => ({
    t, decks: { A: { ...st.A, eq: { ...st.A.eq } }, B: { ...st.B, eq: { ...st.B.eq } } }, crossfader: st.crossfader, level: st.level,
    selected: st.selected,
  });
  const tick = () => {
    t += STEP;
    if (st.A.playing) st.A.position += STEP * (1 + st.A.tempo / 100);
    if (st.B.playing) st.B.position += STEP * (1 + st.B.tempo / 100);
    const s = snap();
    engine.sample(s);
    tutor.sample(s);
  };
  const note = (e: { deck: 'A' | 'B'; type: ControlEvent['type']; delta?: number }) => {
    engine.note({ ...e, t } as ControlEvent);
    tutor.note({ ...e, t } as ControlEvent);
  };
  const run = (seconds: number, each?: (p: number) => void) => {
    const start = t;
    while (t < start + seconds - 1e-9) {
      each?.(Math.min(1, (t - start) / seconds));
      tick();
    }
  };
  /** Waits for the outgoing deck to sit right on a beat (or a phrase start). */
  const waitBeat = (every = 1) => {
    const period = every * BEAT;
    while ((st.A.position % period) > period - STEP || (st.A.position % period) > STEP / 2) tick();
  };

  const o = st.A;
  const i = st.B;
  const done = new Set<string>();
  tutor.start();
  for (let n = 0; n < 4000 && tutor.view().tone !== 'done'; n++) {
    const v = tutor.view();
    if (v.tone === 'fix') {
      if (Object.keys(scripts).length) return v;
      throw new Error(`${key}: ${v.text}`);
    }
    if (v.card) {
      run(2 * 4 * BEAT); // a couple of bars to read the coach's card, then OK
      tutor.dismiss();
      continue;
    }
    const id = v.stepId;
    if (!id || done.has(id)) {
      tick();
      continue;
    }
    done.add(id);
    visited.push(id);
    if (scripts[id]) {
      scripts[id]({ st, o, note, hint: () => tutor.view().hint, say: () => tutor.view().text, view: () => tutor.view(), run, waitBeat, tick });
      tick();
      continue;
    }
    switch (id) {
      case 'fader-down': i.volume = 0; break;
      // Basics: all on deck A, the one playing.
      case 'play-out': case 'b-play': o.playing = true; break;
      case 'b-stop': o.playing = false; break;
      case 'b-cue': o.cue = o.position; break;
      case 'b-to-cue': o.playing = true; run(1); o.position = o.cue; break;
      case 'pick-in': st.selected = 'B'; break;
      case 'pick-out': st.selected = 'A'; break;
      case 'b-fader-down': o.volume = 0; break;
      case 'b-fader-up': o.volume = 0.8; break;
      case 'b-xfade-in': st.crossfader = 1; break;
      case 'b-xfade-out': st.crossfader = -1; break;
      case 'b-xfade-centre': st.crossfader = 0; break;
      case 'b-eq-drag': o.eq.low = -0.5; break;
      case 'b-eq-scroll': o.eq.low = 0; break;
      case 'b-eq-key': o.eq.low = -1; break;
      case 'b-eq-flat': o.eq = { low: 0, mid: 0, high: 0 }; break;
      case 'b-scratch-drag': note({ deck: 'A', type: 'scratch', delta: 0.6 }); break;
      case 'b-scratch-scroll': note({ deck: 'A', type: 'scratch', delta: -0.45 }); tick(); note({ deck: 'A', type: 'scratch-end' }); break;
      // A press holds the record still (a scratch of 0) until the let-go.
      case 'b-hold': note({ deck: 'A', type: 'scratch', delta: 0 }); run(1); break;
      case 'b-let-go': note({ deck: 'A', type: 'scratch-end' }); break;
      case 'b-tempo-up': o.tempo = 4; break;
      case 'b-tempo-reset': o.tempo = 0; break;
      case 'b-nudge': o.tempo = 4; o.nudge = 4; run(1); break;
      case 'play-in': i.playing = true; i.position = o.position; break;
      case 'sync': i.tempo = o.tempo; note({ deck: 'B', type: 'sync' }); break;
      case 'align': case 'align-hand': i.position = o.position; break;
      case 'kill-in-low': i.eq.low = -1; break;
      case 'kill-out-low': o.eq.low = -1; break;
      case 'bring-in-up': i.volume = 1; break;
      case 'cue-beat': case 'cue-phrase': i.playing = false; i.position = 0; i.cue = 0; break;
      case 'open-paused': i.volume = 1; break;
      case 'xfade-out': st.crossfader = -1; break;
      case 'in-volume-up': i.volume = 1; break;
      case 'in-low-up': i.eq.low = 0; break;
      case 'tempo-off': expect(i.tempo, 'the app detunes deck B itself').not.toBe(0); break;
      case 'match-ear': i.tempo = 0; note({ deck: 'B', type: 'tempo' }); break;
      case 'do-raida': run(6, (p) => { st.crossfader = 2 * p - 1; }); break;
      case 'do-blenda': break;
      case 'do-swop:low': waitBeat(); o.eq.low = -1; i.eq.low = 0; break;
      // "A bar later": the next swap waits out the bar after the last one.
      case 'do-swop:mid': run(4 * BEAT); waitBeat(); o.eq.mid = -1; i.eq.mid = 0; break;
      case 'do-swop:high': run(4 * BEAT); waitBeat(); o.eq.high = -1; i.eq.high = 0; break;
      case 'kill-in-all': i.eq.low = -1; i.eq.mid = -0.8; i.eq.high = -1; break;
      case 'in-low-down': i.eq.low = -1; break;
      case 'do-raida-fader': run(5, (p) => (o.volume = 1 - p)); o.volume = 0; break;
      case 'do-drop': waitBeat(); i.playing = true; tick(); note({ deck: 'B', type: 'play' }); break;
      case 'do-kat': waitBeat(); st.crossfader = 1; break;
      case 'do-wosha:high': run(9, (p) => (o.eq.high = -p)); break;
      case 'do-wosha:mid': run(9, (p) => (o.eq.mid = -p)); break;
      case 'do-wosha:low': run(9, (p) => { o.eq.low = -p; i.eq.low = Math.min(0, -1 + 2 * p); }); break;
      case 'do-marsta': i.volume = 1; break;
      case 'hold-marsta': run(4 * BEAT); break;
      case 'do-backwud':
        for (let k = 0; k < 4; k++) {
          note({ deck: 'A', type: 'scratch', delta: -0.5 });
          tick();
        }
        note({ deck: 'A', type: 'scratch-end' });
        o.volume = 0;
        break;
      case 'do-chop:low':
        for (let k = 0; k < 5; k++) {
          waitBeat();
          o.eq.low = -1;
          run(BEAT / 2);
          o.eq.low = 0;
          tick();
        }
        break;
      case 'do-scratcha':
        i.volume = 1;
        for (let k = 0; k < 6; k++) {
          note({ deck: 'B', type: 'scratch', delta: k % 2 ? 0.1 : -0.1 });
          tick();
        }
        i.position = o.position;
        note({ deck: 'B', type: 'scratch-end' });
        break;
      case 'do-dabbul': waitBeat(32); i.playing = true; tick(); break;
      case 'out-low-down': o.eq.low = -1; break;
      case 'out-low-back-up': o.eq.low = 0; break;
      case 'eq-up': i.eq.low = 0; i.eq.mid = 0; i.eq.high = 0; break;
      case 'land':
        if (i.eq.low < 0) {
          i.eq.low = 0;
          o.eq.low = -1;
        }
        st.crossfader = st.crossfader === -1 ? 1 : st.crossfader;
        o.volume = 0;
        break;
      default:
        throw new Error(`No script for step ${id}`);
    }
    tick();
  }
  return tutor.view();
}

describe('every lesson can be finished', () => {
  for (const lesson of TUTORIAL) {
    it(`lands ${lesson.key}`, () => {
      const v = playThrough(lesson.key);
      expect(v.tone, v.text).toBe('done');
      expect(v.stars[0]).toBeGreaterThanOrEqual(1);
    });
  }
});

describe('no lesson ends with the playing deck missing its bass', () => {
  // Nico: Backwud! left the new track playing with its Low killed.
  for (const key of ['backwud', 'combo:pull-up']) {
    it(`${key}: after the cut the coach has deck B's Low put back before the result`, () => {
      let said = '';
      let step: string | null = null;
      let card: unknown = 'none';
      const v = playThrough(key, {
        // Leave the Low where it is: the coach must ask for it.
        land: ({ say, view, run }) => {
          // The line banks a little after the cut.
          for (let k = 0; k < 40 && view().stepId !== 'eq-up' && view().tone !== 'done'; k++) run(0.25);
          run(1);
          said = say();
          step = view().stepId;
          card = view().card;
        },
      });
      expect(said).toBe('Deck B Low up.');
      expect(step).toBe('eq-up');
      expect(card).toBeNull();
      expect(v.tone, v.text).toBe('done');
    });
  }
});

describe('the crossfader counts as volume', () => {
  it('takes deck B out with the crossfader, then brings it in with the crossfader alone', () => {
    let said = '';
    const v = playThrough('blenda', {
      // Deck B's fader stays up the whole lesson.
      'fader-down': ({ st }) => { st.crossfader = -1; },
      'bring-in-up': ({ st, say, run }) => {
        run(0.2);
        said = say();
        st.crossfader = 0;
      },
    });
    // The step names the control that's short, never the fader that's already up (Nico).
    expect(said).toBe('Crossfader to centre (C).');
    expect(v.tone, v.text).toBe('done');
  });

  it('names the fader when that is what holds deck B out, and both when both do', () => {
    let fader = '';
    let both = '';
    playThrough('blenda', {
      'bring-in-up': ({ st, say, run }) => {
        run(0.2);
        fader = say();
        st.crossfader = -1;
        run(0.2);
        both = say();
        st.B.volume = 1;
        st.crossfader = 0;
      },
    });
    expect(fader).toBe('Deck B fader up.');
    expect(both).toBe('Deck B fader up, crossfader to centre (C).');
  });

  it('the by-ear Marsta! step names the crossfader when the fader is already up', () => {
    let said = '';
    playThrough('combo:old-skool', {
      'kill-in-low': ({ st }) => { st.B.eq.low = -1; st.B.volume = 1; st.crossfader = -1; },
      'do-marsta': ({ st, say, run }) => {
        run(0.2);
        said = say();
        st.crossfader = 0;
      },
    });
    expect(said).toBe('Crossfader to centre (C).');
  });
});

describe('a missed Drop! says why', () => {
  it('a press of Play a fifth of a second late', () => {
    const v = playThrough('drop', {
      'do-drop': ({ st, run, waitBeat, tick, note }) => {
        waitBeat();
        run(0.2);
        st.B.playing = true;
        tick();
        note({ deck: 'B', type: 'play' });
      },
    });
    expect(v.card?.term).toBe('No Drop!');
    expect(v.text).toMatch(/2\d\d ms late\. Press Play right on a beat\./);
  });
});

describe('the Raida! lesson', () => {
  it('is faders only: no step touches an EQ', () => {
    const raida = TUTORIAL.find((l) => l.key === 'raida')!;
    expect(raida.steps.map((x) => x.id).filter((id) => /low|mid|high/.test(id))).toEqual([]);
    expect(playThrough('raida').tone).toBe('done');
    expect(landedKeys).toContain('raida');
  });
});

describe('a missed Kat! says why', () => {
  it('a drag that takes too long', () => {
    const v = playThrough('kat', {
      'do-kat': ({ st, run }) => {
        run(0.4, (p) => { st.crossfader = 2 * p - 1; });
        st.crossfader = 1;
      },
    });
    expect(v.card?.term).toBe('No Kat!');
    expect(v.text).toMatch(/Took 0\.4 s.*press Alt\+A/);
  });

  it('a snap off the beat', () => {
    const v = playThrough('kat', {
      'do-kat': ({ st, waitBeat, run }) => {
        waitBeat();
        run(0.12); // about a quarter of a beat at 120 BPM
        st.crossfader = 1;
      },
    });
    expect(v.card?.term).toBe('No Kat!');
    expect(v.text).toMatch(/Quick enough, but 1\d\d ms late \(a Kat! has 80 ms either side\)/);
  });
});

describe('Kat! on the beat as a hand hits it', () => {
  it('lands a snap 65 ms late: the window is ±80 ms, not ±1/8 beat (62 ms at 120 BPM)', () => {
    const v = playThrough('kat', {
      'do-kat': ({ st, waitBeat, run }) => {
        waitBeat();
        run(0.03); // the swap is measured about 65 ms after the beat (the 30 Hz samples)
        st.crossfader = 1;
      },
    });
    expect(v.tone).toBe('done');
    expect(v.stars[0]).toBeGreaterThan(0);
  });
});

describe('the wash out coaches a missed try', () => {
  /** Washes out the given way first, keeps the coach's hint, then turns the High back up and washes it out slowly. */
  const washAfter = (first: (k: Kit) => void) => {
    let hint: string | null = null;
    const v = playThrough('wosha:high', {
      'do-wosha:high': (k) => {
        first(k);
        hint = k.hint();
        k.o.eq.high = 0;
        k.tick();
        k.run(9, (p) => (k.o.eq.high = -p));
      },
    });
    return { v, hint: hint as string | null };
  };

  it('says a rushed wash was too quick, then lands the slow one', () => {
    const { v, hint } = washAfter(({ o, run }) => run(2, (p) => (o.eq.high = -p)));
    // 2 s at 120 BPM: the whole turn is 4 beats.
    expect(hint).toMatch(/^Too quick: 4\.\d beats\. Turn deck A's High back up/);
    expect(v.tone, v.text).toBe('done');
  });

  it('says a jump in the wash broke it', () => {
    const { v, hint } = washAfter(({ o, run }) => {
      run(5, (p) => (o.eq.high = -0.4 * p));
      o.eq.high = -0.9;
      run(0.2);
    });
    expect(hint).toMatch(/^That jumped\./);
    expect(v.tone, v.text).toBe('done');
  });
});

describe('the beatmatch hint', () => {
  const ctx = (i: Partial<DeckSnap>): Ctx => {
    const o = deck({ position: 10 });
    const inc = deck({ position: 10.05, ...i });
    const s: Snapshot = { t: 0, decks: { A: o, B: inc }, crossfader: 0, level: 0.3 };
    return { s, out: 'A', in: 'B', o, i: inc, beat: BEAT, line: false, got: new Set(), synced: false, blendBeats: 0, wash: null };
  };
  it('says how far off the kicks are, live, while a nudge is held, not that the tempo is off', () => {
    expect(matchHint(ctx({ tempo: -3, nudge: -3 }))).toBe('Deck B 50 ms ahead: hold ,');
  });
  it('names the slider way when the speeds really are apart', () => {
    expect(matchHint(ctx({ tempo: 2 }))).toBe('Deck B 2.0% too fast: tempo slider left.');
    expect(matchHint(ctx({ tempo: -2 }))).toBe('Deck B 2.0% too slow: tempo slider right.');
  });
  it('keeps on the speed until it is close enough not to drift into a Minging! (0.2% slow did)', () => {
    expect(matchHint(ctx({ tempo: -0.2 }))).toBe('Deck B 0.2% too slow: tempo slider right.');
    expect(matchHint(ctx({ tempo: -0.05 }))).toBe('Deck B 50 ms ahead: hold ,');
  });
});

describe('the Basics', () => {
  it('come first in Teach me, one lesson per set of controls', () => {
    expect(TUTORIAL.slice(0, 5).map((l) => l.key)).toEqual(['basics:play', 'basics:faders', 'basics:eq', 'basics:record', 'basics:tempo']);
  });

  it('play, stop, cue, jump back to the cue and pick each deck', () => {
    expect(playThrough('basics:play').tone).toBe('done');
    expect(visited).toEqual(['b-stop', 'b-cue', 'b-to-cue', 'pick-in', 'pick-out']);
  });

  it('wait for the DJ to pick deck B', () => {
    const v = playThrough('basics:play', { 'pick-in': () => {} });
    expect(v.stepId).toBe('pick-in');
    expect(v.text).toBe('Pick deck B: click it, or press →.');
  });

  it('hold the record: still for a beat under the press, then let go', () => {
    expect(playThrough('basics:record').tone).toBe('done');
    // A press that keeps moving is a scratch, not a hold: the step waits, and says to keep it still.
    let hint: string | null = null;
    let step: string | null = null;
    playThrough('basics:record', {
      'b-hold': (k) => {
        k.note({ deck: 'A', type: 'scratch', delta: 0 });
        for (let n = 0; n < 40; n++) {
          k.note({ deck: 'A', type: 'scratch', delta: 0.05 });
          k.tick();
        }
        hint = k.hint();
        step = visited[visited.length - 1];
      },
    });
    expect(step).toBe('b-hold');
    expect(hint).toBe('Keep it still.');
  });

  it('a stopped deck doesn\'t send the coach back, and a mix along the way doesn\'t end the lesson', () => {
    expect(playThrough('basics:faders', { 'b-xfade-in': (k) => { k.st.B.playing = true; k.st.crossfader = 1; } }).tone).toBe('done');
  });

  it('end with every star', () => {
    let saved = '';
    const storage = { getItem: () => saved || null, setItem: (_: string, v: string) => { saved = v; } };
    expect(playThrough('basics:tempo', {}, storage).tone).toBe('done');
    expect(JSON.parse(saved).results['basics:tempo'].stars).toBe(3);
  });

  it('leave the trick lessons straight on the trick', () => {
    expect(playThrough('raida').tone).toBe('done');
    expect(visited.slice(0, 2)).toEqual(['xfade-out', 'play-in']);
    expect(visited.some((id) => id === 'pick-in' || id.startsWith('b-'))).toBe(false);
  });
});

describe('a swap made one knob after the other', () => {
  /** The way a mouse swaps a band: out's knob down, a moment to reach the other, in's knob up. */
  const byMouse = (band: 'low' | 'mid' | 'high', reach: number) => (k: Kit) => {
    if (band !== 'low') k.run(4 * BEAT);
    k.waitBeat();
    k.run(0.25, (p) => (k.o.eq[band] = -p));
    k.o.eq[band] = -1;
    k.run(reach);
    const from = k.st.B.eq[band];
    k.run(0.25, (p) => (k.st.B.eq[band] = from + (0 - from) * p));
    k.st.B.eq[band] = 0;
  };

  it('counts in the Trippul Swop! lesson, every band', () => {
    const v = playThrough('combo:trippul', {
      'do-swop:low': byMouse('low', 0.4),
      'do-swop:high': byMouse('high', 0.4),
      'do-swop:mid': byMouse('mid', 0.4),
    });
    expect(v.tone, v.text).toBe('done');
    expect(landedKeys).toEqual(expect.arrayContaining(['swop:low', 'swop:high', 'swop:mid', 'combo:trippul']));
  });

  it('counts in the Tea! lesson the moment the new Low is up', () => {
    let got = false;
    const v = playThrough('combo:tea', {
      'do-swop:low': (k) => {
        byMouse('low', 0.4)(k);
        k.tick();
        got = landedKeys.includes('swop:low');
      },
    });
    expect(got).toBe(true);
    expect(v.tone, v.text).toBe('done');
  });

  it('asks for the old Low back up when the Tea! chops end with it down, then takes a real swap', () => {
    let asked = '';
    const v = playThrough('combo:tea', {
      'do-chop:low': (k) => {
        for (let n = 0; n < 4; n++) {
          k.waitBeat();
          k.o.eq.low = -1;
          if (n === 3) break;
          k.run(BEAT / 2);
          k.o.eq.low = 0;
          k.tick();
        }
        k.tick();
      },
      'out-low-back-up': (k) => {
        asked = k.say();
        k.run(BEAT / 2);
        k.o.eq.low = 0;
      },
    });
    expect(asked).toMatch(/Deck A's Low back up\.$/);
    expect(landedKeys).toEqual(expect.arrayContaining(['chop:low', 'swop:low', 'combo:tea']));
    expect(v.tone, v.text).toBe('done');
  });

  it('says why a swap with too long a reach didn\'t count, then takes the next one', () => {
    let hint: string | null = null;
    const v = playThrough('combo:trippul', {
      'do-swop:high': (k) => {
        byMouse('high', 1.5)(k);
        k.tick();
        hint = k.hint();
        k.o.eq.high = 0;
        k.st.B.eq.high = -1;
        k.run(4 * BEAT);
        k.waitBeat();
        k.o.eq.high = -1;
        k.st.B.eq.high = 0;
      },
    });
    expect(hint).toMatch(/^That didn't count\. 3\.\d beats between the two knobs: turn the second within 2 beats of the first\. Put the Highs back/);
    expect(v.tone, v.text).toBe('done');
  });
});

describe('Kat Froat! says what went wrong', () => {
  /** Scratches deck B in and lets go with it `ahead` seconds off deck A, then reads the coach's hint a bit later. */
  const letGoOff = (ahead: number, read = 1.2) => {
    let hint: string | null = null;
    const v = playThrough('combo:kat-froat', {
      'do-scratcha': ({ st, o, note, tick, run, hint: h }) => {
        st.B.volume = 1;
        for (let k = 0; k < 6; k++) {
          note({ deck: 'B', type: 'scratch', delta: k % 2 ? 0.1 : -0.1 });
          tick();
        }
        st.B.position = o.position + ahead;
        note({ deck: 'B', type: 'scratch-end' });
        run(read);
        hint = h();
      },
    });
    return { v, hint: hint as string | null };
  };

  it('a let-go a little off the beat: the hint says by how much, and the step waits for another go', () => {
    const { hint } = letGoOff(0.1);
    expect(hint).toMatch(/^Deck B landed 100 ms ahead of the beat\. Scratch again/);
  });

  it('a let-go far off the beat: the fail card says the let-go, not just the clash', () => {
    const { v } = letGoOff(-0.15, 4);
    expect(v.card?.term).toBe('Let go off the beat');
    expect(v.text).toMatch(/Deck B landed 150 ms behind the beat/);
  });

  it('a let-go with the fader down says so', () => {
    let hint: string | null = null;
    playThrough('combo:kat-froat', {
      'do-scratcha': ({ st, o, note, tick, run, hint: h }) => {
        st.B.volume = 0;
        for (let k = 0; k < 6; k++) {
          note({ deck: 'B', type: 'scratch', delta: k % 2 ? 0.1 : -0.1 });
          tick();
        }
        st.B.position = o.position;
        note({ deck: 'B', type: 'scratch-end' });
        run(1.2);
        hint = h();
      },
    });
    expect(hint).toMatch(/fader was down when you let go/);
  });

  it('the cut is a crossfader snap, and a slow one says how long it took', () => {
    const lesson = TUTORIAL.find((l) => l.key === 'combo:kat-froat')!;
    expect(lesson.steps.map((x) => x.id)).toContain('do-kat');
    const v = playThrough('combo:kat-froat', {
      'do-kat': ({ st, run }) => {
        run(0.4, (p) => { st.crossfader = p; });
        st.crossfader = 1;
      },
    });
    expect(v.card?.term).toBe('No Kat Froat!');
    expect(v.text).toMatch(/Took 0\.4 s.*press Alt\+A/);
  });
});

/** The longest a step's line may be: the lesson strip's bubble shows it big, beside the coach, without scrolling. */
const SAY_MAX = 66;

describe('every step is short enough for the coach\'s bubble', () => {
  it(`says each step in ${SAY_MAX} characters or less, both decks either way round`, () => {
    const d: DeckSnap = { playing: true, position: 0, cue: 0, bpm: 120, beatOffset: 0, tempo: 0, key: null, volume: 1, eq: { low: 0, mid: 0, high: 0 } };
    const long: string[] = [];
    for (const out of ['A', 'B'] as const) for (const l of TUTORIAL) for (const step of l.steps) {
      const c: Ctx = {
        s: { t: 0, decks: { A: d, B: d }, crossfader: 0, level: 0 }, out, in: out === 'A' ? 'B' : 'A', o: d, i: d, beat: 0.5,
        line: false, got: new Set(), synced: false, blendBeats: 0, wash: null, washes: {}, swaps: {}, letGo: null,
      };
      const said = step.say(c);
      if (said.length > SAY_MAX) long.push(`${l.key} ${step.id}: ${said}`);
    }
    expect(long).toEqual([]);
  });
});

describe('the Marsta! lesson', () => {
  it('ends on the match by hand: no bring-in, no fade', () => {
    const v = playThrough('marsta');
    expect(v.tone, v.text).toBe('done');
    expect(visited).not.toContain('do-marsta');
    expect(visited).not.toContain('land');
  });
});

describe('Rank! in lessons', () => {
  it('only the Raida! lesson, faders only with both basses up, turns Rank! off', () => {
    expect(TUTORIAL.filter((l) => l.mudOk).map((l) => l.key)).toEqual(['raida']);
  });
});
