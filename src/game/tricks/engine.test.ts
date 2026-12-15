import { describe, expect, it } from 'vitest';
import { createTrickEngine, mingingDetail, RAN_OUT_DETAIL, type TrickEvent } from './engine';
import type { DeckSnap, Snapshot } from './signals';

const BPM = 120; // a beat every 0.5 s
const STEP = 1 / 30;

function deck(over: Partial<DeckSnap> = {}): DeckSnap {
  return {
    playing: true, position: 0, cue: 0, bpm: BPM, beatOffset: 0, tempo: 0, key: null,
    volume: 1, eq: { low: 0, mid: 0, high: 0 }, ...over,
  };
}

/** Drives an engine through time; `set` changes the controls from now on. */
function rig() {
  const events: TrickEvent[] = [];
  const engine = createTrickEngine((e) => events.push(e));
  let t = 0;
  const state = {
    A: deck({ playing: true }),
    B: deck({ playing: false }),
    crossfader: -1,
    level: 0.3,
  };
  const snap = (): Snapshot => ({
    t,
    decks: { A: { ...state.A, eq: { ...state.A.eq } }, B: { ...state.B, eq: { ...state.B.eq } } },
    crossfader: state.crossfader,
    level: state.level,
  });
  /** Runs `seconds`, calling `each(progress 0..1)` before every sample. */
  const run = (seconds: number, each?: (p: number) => void) => {
    const end = t + seconds;
    const start = t;
    while (t < end - 1e-9) {
      t += STEP;
      state.A.position += state.A.playing ? STEP : 0;
      state.B.position += state.B.playing ? STEP : 0;
      each?.(Math.min(1, (t - start) / seconds));
      engine.sample(snap());
    }
  };
  const names = () => events.filter((e) => e.type === 'trick').flatMap((e) => (e.type === 'trick' ? e.entries.map((x) => x.key) : []));
  return { engine, events, state, run, names, now: () => t };
}

describe('trick engine', () => {
  it('scores Blenda! for 32 beats together with the kicks synced, 15 ms apart (one bass down)', () => {
    const r = rig();
    r.run(4);
    // B in on the beat but 15 ms late (inside the ±20 ms synced rule), its bass down so the basses don't clash.
    r.state.B = deck({ playing: true, position: r.state.A.position - 0.015, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(17);
    expect(r.names()).toContain('blenda');
  });

  it('gives no Blenda! with the kicks 50 ms apart: a flam is not synced', () => {
    const r = rig();
    r.run(4);
    r.state.B = deck({ playing: true, position: r.state.A.position - 0.05, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(17);
    expect(r.names()).not.toContain('blenda');
  });

  it('in practice (a lesson) still lands the line, but score and heat stay put', () => {
    const r = rig();
    r.engine.setPractice(true);
    r.run(4);
    r.state.B = deck({ playing: true, position: 0, eq: { low: -1, mid: 0, high: -1 } });
    r.state.crossfader = -0.6;
    r.run(8, (p) => (r.state.crossfader = -0.6 + 0.8 * p));
    r.state.A.eq.high = -1;
    r.state.B.eq.high = 0;
    r.state.A.eq.low = -1;
    r.state.B.eq.low = 0;
    r.run(8, (p) => (r.state.crossfader = 0.2 + 0.8 * p));
    r.run(4);
    expect(r.names()).toContain('raida');
    expect(r.events.some((e) => e.type === 'land')).toBe(true);
    expect(r.engine.getState()).toMatchObject({ score: 0, heat: 0, lines: 0 });
  });

  it('scores Kickflip!: Raida! plus a Swop!, and lands the line', () => {
    const r = rig();
    r.run(4);
    // B comes in on the beat grid with its lows and highs down, crossfader still on A's side but cracked open.
    r.state.B = deck({ playing: true, position: 0, eq: { low: -1, mid: 0, high: -1 } });
    r.state.crossfader = -0.6;
    r.run(8, (p) => (r.state.crossfader = -0.6 + 0.8 * p)); // 16 beats of fade to +0.2
    r.state.A.eq.high = -1; // swap the highs and lows in one move
    r.state.B.eq.high = 0;
    r.state.A.eq.low = -1;
    r.state.B.eq.low = 0;
    r.run(8, (p) => (r.state.crossfader = 0.2 + 0.8 * p)); // and on to B
    r.run(4);
    expect(r.names()).toEqual(expect.arrayContaining(['raida', 'swop:high', 'combo:kickflip']));
    const land = r.events.find((e) => e.type === 'land');
    expect(land?.type).toBe('land');
    if (land?.type === 'land') expect(land.total).toBeGreaterThan(0);
  });

  it('bails with Minging! when the kicks sit over a quarter beat apart for a bar', () => {
    const r = rig();
    r.run(2);
    // B comes in 0.3 beat (0.15 s at 120 BPM) off A's grid, basses swapped so Rank! stays out of it.
    r.state.B = deck({ playing: true, position: 0.15, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(9);
    const bail = r.events.find((e) => e.type === 'bail');
    expect(bail).toMatchObject({ id: 'minging', detail: "Deck B's kicks landed 150 ms ahead of deck A's. Nudge it back in line." });
  });

  it('only warns while the kicks flam under a quarter beat apart, saying which nudge key closes it', () => {
    const r = rig();
    r.run(2);
    // 0.2 beat (100 ms at 120 BPM): a flam, not a trainwreck.
    r.state.B = deck({ playing: true, position: 0.1, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(12);
    expect(r.events.some((e) => e.type === 'bail')).toBe(false);
    const last = r.events.filter((e) => e.type === 'progress').at(-1);
    expect(last?.type === 'progress' && last.items.find((p) => p.id === 'marsta')?.hint).toBe('Deck B 100 ms ahead: hold ,');
  });

  it('says when a small speed gap (a by-ear match) is what pulled the kicks apart, or when the speeds are apart', () => {
    const snap = (b: Partial<DeckSnap>): Snapshot =>
      ({ t: 0, decks: { A: deck({ position: 10 }), B: deck({ position: 10.07, ...b }) }, crossfader: 0, level: 0.3 });
    expect(mingingDetail(snap({ tempo: 0.2 }), 'A', 'B', 0.14)).toBe(
      "Deck B's kicks landed 70 ms ahead of deck A's. It's 0.2% faster, so they keep drifting: nudge, or fine-tune its tempo.");
    expect(mingingDetail(snap({ tempo: -3 }), 'A', 'B', 0.14)).toBe('Deck B is 3.0% slower than deck A. Sync it, or match the tempo slider.');
  });

  it("doesn't judge the beats while a deck's clock settles after it starts", () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, position: 0.125, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(5.5);
    expect(r.events.some((e) => e.type === 'bail')).toBe(false);
    r.state.B.position = Math.round(r.state.B.position * 2) / 2 + r.state.A.position % 0.5; // nudged into phase
    r.run(10);
    expect(r.events.some((e) => e.type === 'bail' && e.id === 'minging')).toBe(false);
  });

  it('still bails with Minging! at once on a tempo gap, settling or not', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, tempo: 3, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(3);
    expect(r.events.some((e) => e.type === 'bail' && e.id === 'minging')).toBe(true);
  });

  it("doesn't call a held nudge a trainwreck: its 3% is the nudge, not the slider", () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(6);
    // Held a beat and a half: about 45 ms of nudge, well inside the quarter-beat line.
    r.state.B = { ...r.state.B, tempo: -3, nudge: -3 };
    r.run(1.5);
    r.state.B = { ...r.state.B, tempo: 0, nudge: 0 };
    r.run(2);
    expect(r.events.some((e) => e.type === 'bail' && e.id === 'minging')).toBe(false);
  });

  it('settles again after a cue jump', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(8);
    r.state.B.position += 10.125; // jumped a quarter beat off
    r.run(4);
    expect(r.events.some((e) => e.type === 'bail')).toBe(false);
    r.run(6);
    expect(r.events.some((e) => e.type === 'bail' && e.id === 'minging')).toBe(true);
  });

  it('bails with Rank! when both basses play together for four bars', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true });
    r.state.crossfader = 0;
    r.run(10);
    expect(r.events.some((e) => e.type === 'bail' && e.id === 'rank')).toBe(true);
  });

  it('calls no Rank! in a lesson that keeps both basses up on purpose (the Raida! lesson), only there', () => {
    const lesson = rig();
    lesson.engine.setPractice(true);
    lesson.engine.setMudOk(true);
    lesson.run(2);
    lesson.state.B = deck({ playing: true });
    lesson.state.crossfader = 0;
    lesson.run(10);
    expect(lesson.events.some((e) => e.type === 'bail' && e.id === 'rank')).toBe(false);
    // Outside practice the flag does nothing: free play still calls it.
    const free = rig();
    free.engine.setMudOk(true);
    free.run(2);
    free.state.B = deck({ playing: true });
    free.state.crossfader = 0;
    free.run(10);
    expect(free.events.some((e) => e.type === 'bail' && e.id === 'rank')).toBe(true);
  });

  it('scores Kat! for a crossfader slam on the beat', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, position: 0.0 });
    r.state.crossfader = -0.95;
    r.run(1.9); // just before a beat: the swap lands on it
    r.run(0.1, (p) => (r.state.crossfader = -0.95 + 1.95 * p));
    r.run(3);
    expect(r.names()).toContain('kat');
  });

  it('scores Kat! for a cut from a centred blend to the new deck end on the beat', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, position: 0.0 });
    r.state.crossfader = 0;
    r.run(1.98);
    r.state.crossfader = 1; // the old deck gone at once
    r.run(3);
    expect(r.names()).toContain('kat');
  });

  it('scores Kat! for a quick flick in steps with short pauses between them', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, position: 0.0 });
    r.state.crossfader = -1;
    r.run(1.94);
    for (const x of [-0.5, 0, 0.5, 1]) {
      r.state.crossfader = x;
      r.run(0.03);
    }
    r.run(3);
    expect(r.names()).toContain('kat');
  });

  it('gives no Kat! for the new deck slammed in while the old one plays on', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, position: 0.0, volume: 0 });
    r.state.crossfader = 0;
    r.run(1.98);
    r.state.B.volume = 1;
    r.run(3);
    expect(r.names()).not.toContain('kat');
  });

  it('gives a cut after a bar of blending Kat! but no Raida!', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, position: 0.0, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(3.98); // two bars both up
    r.state.crossfader = 1;
    r.run(4);
    expect(r.names()).toContain('kat');
    expect(r.names()).not.toContain('raida');
  });

  it('gives no Kat! for a slam between beats', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, position: 0.0 });
    r.state.crossfader = -0.95;
    r.run(1.6); // the swap lands a quarter beat off
    r.run(0.1, (p) => (r.state.crossfader = -0.95 + 1.95 * p));
    r.run(3);
    expect(r.names()).not.toContain('kat');
  });

  it('scores Drop! when the next track starts from its cue on a beat with its fader open', () => {
    const r = rig();
    r.run(1.98);
    r.state.crossfader = 0;
    r.state.A.eq.low = -1;
    r.state.B = deck({ playing: false, position: 0, cue: 0 });
    r.run(0.02);
    r.state.B.playing = true;
    r.engine.note({ t: r.now(), deck: 'B', type: 'play' });
    r.run(1);
    expect(r.names()).toContain('drop');
  });

  describe('Scratcha!', () => {
    /** A playing, beatmatched B with its fader down; opens it, rocks the record, lets go `late` beats off A's grid. */
    function scratchIn(r: ReturnType<typeof rig>, late: number) {
      r.run(4);
      r.state.B = deck({ playing: true, position: 10, volume: 0 });
      r.run(2);
      r.state.B.volume = 1;
      r.state.crossfader = 0;
      for (let k = 0; k < 6; k++) {
        const delta = k % 2 ? 0.1 : -0.1;
        r.state.B.position += delta;
        r.engine.note({ t: r.now(), deck: 'B', type: 'scratch', delta });
        r.run(STEP);
      }
      r.state.B.position = r.state.A.position + 8 - late * 0.5; // let go: B's beat `late` beats off A's
      r.engine.note({ t: r.now(), deck: 'B', type: 'scratch-end' });
      r.run(2);
    }

    it('scores a rolling deck scratched in and let go on the beat', () => {
      const r = rig();
      scratchIn(r, 0.05);
      expect(r.names()).toContain('scratcha');
    });

    it('gives none when the let-go lands a quarter beat off', () => {
      const r = rig();
      scratchIn(r, 0.25);
      expect(r.names()).not.toContain('scratcha');
    });

    it('gives none for a stopped deck: letting go of its record leaves it stopped', () => {
      const r = rig();
      r.run(4);
      r.state.B = deck({ playing: false, position: 0, volume: 1 });
      r.state.crossfader = 0;
      for (let k = 0; k < 6; k++) {
        r.engine.note({ t: r.now(), deck: 'B', type: 'scratch', delta: k % 2 ? 0.1 : -0.1 });
        r.run(STEP);
      }
      r.engine.note({ t: r.now(), deck: 'B', type: 'scratch-end' });
      r.run(2);
      expect(r.names()).not.toContain('scratcha');
    });
  });

  it('keeps the counting free of key presses: Chop! from the knob value alone', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(0.6);
    // Kill A's lows on four beats in a row (beats fall every 0.5 s; each kill lands just after one).
    for (let i = 0; i < 4; i++) {
      r.run(0.4, () => (r.state.A.eq.low = 0));
      r.run(0.1, () => (r.state.A.eq.low = -1));
    }
    r.run(0.2);
    expect(r.names()).toContain('chop:low');
  });

  it('scores Chop! for four Alt-snapped kills a hair after the beat on a fast track (170 BPM)', () => {
    const r = rig();
    r.state.A = deck({ playing: true, bpm: 170 });
    r.run(2);
    r.state.B = deck({ playing: true, bpm: 170, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(1);
    // A hand pressing Alt+N 30 ms after each heard beat, and Alt+M halfway to the next: the knob jumps at the
    // press, the engine only sees it at its next sample (up to 1/30 s later).
    const beat = 60 / 170;
    const first = Math.ceil(r.state.A.position / beat) + 1;
    for (let k = first; k < first + 4; k++) {
      const killAt = k * beat + 0.03;
      const backAt = k * beat + beat / 2;
      while (r.state.A.position < backAt) {
        r.run(STEP, () => {
          r.state.A.eq.low = r.state.A.position >= killAt && r.state.A.position < backAt ? -1 : 0;
        });
      }
    }
    r.run(0.2);
    expect(r.names()).toContain('chop:low');
  });

  it('scores Wosha! for an EQ turned from flat to the bottom over exactly 2 bars', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(1);
    // 2 bars at 120 BPM: 4 s, evenly, the whole turn from Flat to the bottom.
    r.run(4, (p) => (r.state.A.eq.high = -p));
    r.state.A.eq.high = -1;
    r.run(1);
    expect(r.names()).toContain('wosha:high');
  });

  it('counts Chop! on either deck, the incoming one too', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(0.6);
    // Chop the incoming deck's highs on four beats in a row: a Chop! too (Nico: any deck).
    for (let i = 0; i < 4; i++) {
      r.run(0.4, () => (r.state.B.eq.high = 0));
      r.run(0.1, () => (r.state.B.eq.high = -1));
    }
    r.run(0.2);
    expect(r.names().filter((n) => n.startsWith('chop'))).toEqual(['chop:high']);
  });

  /** Brings B in with its mids low but heard, then swaps highs, lows and mids `gap` seconds apart. */
  function threeSwops(gap: number) {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, eq: { low: -1, mid: -0.8, high: -1 } });
    r.state.crossfader = 0;
    r.run(1);
    for (const band of ['high', 'low', 'mid'] as const) {
      r.state.A.eq[band] = -1;
      r.state.B.eq[band] = 0;
      r.run(gap);
    }
    return r;
  }

  it('scores Trippul Swop! for swaps on all three bands at least 4 beats apart', () => {
    const r = threeSwops(2.5); // 5 beats apart
    expect(r.names()).toEqual(expect.arrayContaining(['swop:high', 'swop:mid', 'swop:low', 'combo:trippul']));
  });

  it('scores Trippul Swop! for swaps on beats a bar apart that read a few ms under 4 beats', () => {
    const r = threeSwops(1.99); // 3.98 beats apart
    expect(r.names()).toContain('combo:trippul');
  });

  it('gives no Trippul Swop! when the swaps come under 4 beats apart', () => {
    const r = threeSwops(1); // 2 beats apart
    expect(r.names()).toEqual(expect.arrayContaining(['swop:high', 'swop:mid', 'swop:low']));
    expect(r.names()).not.toContain('combo:trippul');
  });

  /** B in with its highs down, then A's High turned down and B's up by hand, `gap` seconds between the two turns. */
  function mouseSwap(gap: number) {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, eq: { low: -1, mid: 0, high: -1 } });
    r.state.crossfader = 0;
    r.run(1);
    r.run(0.25, (p) => (r.state.A.eq.high = -p));
    r.state.A.eq.high = -1;
    r.run(gap);
    r.run(0.25, (p) => (r.state.B.eq.high = -1 + p));
    r.state.B.eq.high = 0;
    r.run(1 / 30); // one sample with B's High back up
    return { r };
  }

  it('scores a Swop! made one knob after the other, the way a mouse does it', () => {
    // Over a beat from A's High down to B's back up; it counts at once, the moment B's High is up.
    const { r } = mouseSwap(0.4);
    expect(r.names()).toContain('swop:high');
  });

  it('gives no Swop! when the second knob turns over 2 beats after the first', () => {
    const { r } = mouseSwap(1.2);
    expect(r.names()).not.toContain('swop:high');
  });

  it('gives no Swop! for slow turns: that\'s a wash', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, eq: { low: -1, mid: 0, high: -1 } });
    r.state.crossfader = 0;
    r.run(1);
    r.run(2.5, (p) => {
      r.state.A.eq.high = -p;
      r.state.B.eq.high = -1 + p;
    });
    expect(r.names()).not.toContain('swop:high');
  });

  it('gives no Swop! when both bands sat up together for more than a beat first', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(1.5); // both highs up for three beats
    r.state.A.eq.high = -1;
    r.state.B.eq.high = 0;
    r.run(1);
    expect(r.names()).not.toContain('swop:high');
  });

  it('bails with Naff! when the room goes quiet for over a second', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(1);
    r.state.level = 0.01;
    r.run(1.2);
    expect(r.events.some((e) => e.type === 'bail' && e.id === 'naff')).toBe(true);
  });

  it('gives Naff! when the last track heard plays out and the room goes quiet, with no line open', () => {
    const r = rig();
    r.state.A = deck({ playing: true, duration: 3 });
    r.run(3);
    r.state.A.playing = false; // played to its end
    r.state.level = 0;
    r.run(1.2);
    const naff = r.events.find((e) => e.type === 'bail' && e.id === 'naff');
    expect(naff).toMatchObject({ lost: 0, detail: RAN_OUT_DETAIL });
    r.run(3);
    expect(r.events.filter((e) => e.type === 'bail').length).toBe(1); // once, not every second
  });

  it('gives no Naff! when the DJ stops the music, or another deck is still heard', () => {
    const r = rig();
    r.state.A = deck({ playing: true, duration: 30 });
    r.run(3);
    r.state.A.playing = false; // stopped mid-track
    r.state.level = 0;
    r.run(2);
    // B plays on while A runs out.
    r.state.B = deck({ playing: true, duration: 60 });
    r.state.crossfader = 0;
    r.state.level = 0.3;
    r.state.A = deck({ playing: true, position: 29, duration: 30 });
    r.run(1.1);
    r.state.A.playing = false;
    r.run(2);
    expect(r.events.some((e) => e.type === 'bail')).toBe(false);
  });

  it('gives no Naff! for music running out during a lesson', () => {
    const r = rig();
    r.engine.setPractice(true);
    r.state.A = deck({ playing: true, duration: 3 });
    r.run(3);
    r.state.A.playing = false;
    r.state.level = 0;
    r.run(2);
    expect(r.events.some((e) => e.type === 'bail')).toBe(false);
  });

  it('cools heat only after the 64-bar hold', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, eq: { low: -1, mid: 0, high: -1 } });
    r.state.crossfader = 0;
    r.run(1);
    r.state.A.eq.high = -1;
    r.state.B.eq.high = 0;
    r.state.A.eq.low = -1;
    r.state.B.eq.low = 0;
    r.run(1);
    r.state.crossfader = 1;
    r.run(4);
    const heat = r.engine.getState().heat;
    expect(heat).toBeGreaterThan(0);
    r.run(60 * 2); // 60 bars at 2 s a bar: still holding
    expect(r.engine.getState().heat).toBe(heat);
    r.run(10 * 2);
    expect(r.engine.getState().heat).toBeLessThan(heat);
  });

  it('scores Marsta! for a by-ear match after a synced load, once the tempo was moved off by hand', () => {
    const r = rig();
    r.engine.note({ t: r.now(), deck: 'B', type: 'load' });
    r.engine.note({ t: r.now(), deck: 'B', type: 'sync' });
    r.run(1);
    // The DJ knocks B's tempo off, then finds the match again with the slider.
    r.state.B.tempo = 2;
    r.engine.note({ t: r.now(), deck: 'B', type: 'tempo' });
    r.run(1);
    r.state.B.tempo = 0;
    r.engine.note({ t: r.now(), deck: 'B', type: 'tempo' });
    r.run(1);
    r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    // Judged once both clocks settle after the start, then held on the beat for a bar.
    r.run(9);
    expect(r.names()).toContain('marsta');
  });

  it('Marsta! needs the kicks synced (±20 ms): 50 ms apart is a flam, 15 ms is ★, 5 ms is ★★', () => {
    const play = (late: number) => {
      const r = rig();
      r.engine.note({ t: r.now(), deck: 'B', type: 'load' });
      r.run(1);
      r.state.B = deck({ playing: true, position: r.state.A.position - late, volume: 0 });
      r.run(9);
      let stars = 0;
      for (const e of r.events) if (e.type === 'trick') for (const x of e.entries) if (x.key === 'marsta') stars = Math.max(stars, x.stars ?? 0);
      return stars;
    };
    expect(play(0.05)).toBe(0);
    expect(play(0.015)).toBe(1);
    expect(play(0.005)).toBe(2);
  });

  it('lands Marsta! on its own once the match holds a bar in the headphones, then clears it until the decks come apart', () => {
    const r = rig();
    r.engine.note({ t: r.now(), deck: 'B', type: 'load' });
    r.run(1);
    // B plays in the headphones (fader down), matched and on A's beat.
    r.state.B = deck({ playing: true, position: r.state.A.position + 8, volume: 0, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(10);
    // Banked at once: no transition needed.
    expect(r.names()).toEqual(['marsta']);
    expect(r.events.filter((e) => e.type === 'land')).toHaveLength(1);
    const marstaBars = () => r.events.filter((e) => e.type === 'progress').at(-1);
    // Banked: no hold bar building again, only the locked guide (the header's "Synced!").
    const bar = marstaBars();
    expect(bar?.type === 'progress' ? bar.items.filter((p) => p.id === 'marsta').map((p) => [p.value, p.hint]) : []).toEqual([[0, 'Locked.']]);
    // Bringing B in on the same match doesn't score it again.
    r.state.B.volume = 1;
    r.run(1);
    expect(r.names()).toEqual(['marsta']);
    // The kicks come apart (a third of a beat), then line up again: a new match, scored again.
    r.state.B.volume = 0;
    r.run(3);
    r.state.B.position += 0.17;
    r.run(1);
    r.state.B.position -= 0.17;
    r.run(4);
    expect(r.names()).toEqual(['marsta', 'marsta']);
  });

  it('gives ★★★ Marsta! only with the bars lined up too, and says how far apart they are', () => {
    const best = (offset: number) => {
      const r = rig();
      r.engine.note({ t: r.now(), deck: 'B', type: 'load' });
      r.run(1);
      r.state.B = deck({ playing: true, position: r.state.A.position + offset, volume: 0 });
      r.run(20);
      let stars = 0;
      for (const e of r.events) if (e.type === 'trick') for (const x of e.entries) if (x.key === 'marsta') stars = Math.max(stars, x.stars ?? 0);
      const hints = r.events.flatMap((e) => (e.type === 'progress' ? e.items.filter((p) => p.id === 'marsta' && p.hint).map((p) => p.hint) : []));
      const last = r.events.filter((e) => e.type === 'progress').at(-1);
      const after = last?.type === 'progress' ? last.items.filter((p) => p.id === 'marsta') : [];
      return { stars, hints, after };
    };
    expect(best(8).stars).toBe(3); // 16 beats on: bar on bar
    const off = best(8.5); // a beat on: kick on kick, bar against bar
    expect(off.stars).toBeGreaterThan(0);
    expect(off.stars).toBeLessThan(3);
    expect(off.hints.some((h) => h?.includes('Bars 1 beat apart: ★★★ needs them in line.'))).toBe(true);
    // Once banked, no star tip stays up (the landed card said what ★★★ needs): just the locked guide.
    expect(off.after.map((p) => p.hint)).toEqual(['Locked.']);
  });

  it('gives no Marsta! when the speeds match but the beats sit a quarter beat apart', () => {
    const r = rig();
    r.engine.note({ t: r.now(), deck: 'B', type: 'load' });
    r.run(1);
    r.state.B = deck({ playing: true, position: r.state.A.position + 0.125, volume: 0, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(10);
    r.state.B.volume = 1;
    r.run(1);
    expect(r.names()).not.toContain('marsta');
  });

  it('gives no Marsta! when Sync made the match', () => {
    const r = rig();
    r.engine.note({ t: r.now(), deck: 'B', type: 'load' });
    r.run(1);
    r.state.B.tempo = 2;
    r.engine.note({ t: r.now(), deck: 'B', type: 'tempo' });
    r.run(1);
    r.state.B.tempo = 0;
    r.engine.note({ t: r.now(), deck: 'B', type: 'sync' });
    r.run(1);
    r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(1);
    expect(r.names()).not.toContain('marsta');
  });

  it('scores Marsta! after a Sync once the DJ knocks either deck off the match and finds it again by hand', () => {
    const r = rig();
    r.engine.note({ t: r.now(), deck: 'B', type: 'load' });
    r.run(1);
    r.engine.note({ t: r.now(), deck: 'B', type: 'sync' });
    r.run(1);
    // Off and back by hand on deck A, the playing deck: from here the match is by ear.
    r.state.A.tempo = 2;
    r.engine.note({ t: r.now(), deck: 'A', type: 'tempo' });
    r.run(1);
    r.state.A.tempo = 0;
    r.engine.note({ t: r.now(), deck: 'A', type: 'tempo' });
    r.run(1);
    r.state.B = deck({ playing: true, position: r.state.A.position + 8, volume: 0, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(10);
    r.state.B.volume = 1;
    r.run(0.5);
    expect(r.names()).toContain('marsta');
  });

  it('keeps a by-ear match held in the headphones for when the deck comes in, even if the beats drift after', () => {
    const r = rig();
    r.engine.note({ t: r.now(), deck: 'B', type: 'load' });
    r.run(1);
    r.state.B = deck({ playing: true, position: r.state.A.position + 8, volume: 0, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(10);
    // A hold building with no line open shows as a progress bar.
    const free = r.events.filter((e) => e.type === 'progress' && e.items.some((p) => p.id === 'marsta'));
    expect(free.length).toBeGreaterThan(0);
    // The beats slip a quarter beat (a nudge too far), then B comes in: the held match still counts.
    r.state.B.position += 0.125;
    r.run(1);
    r.state.B.volume = 1;
    r.run(0.5);
    expect(r.names()).toContain('marsta');
  });

  describe('the Marsta! hint, close but not there yet', () => {
    const hints = (r: ReturnType<typeof rig>) =>
      r.events.flatMap((e) => (e.type === 'progress' ? e.items.filter((p) => p.id === 'marsta' && p.hint).map((p) => p.hint) : []));
    const cue = (over: Partial<DeckSnap>) => {
      const r = rig();
      r.engine.note({ t: r.now(), deck: 'B', type: 'load' });
      r.run(1);
      // B plays in the headphones (fader down) while A plays out.
      r.state.B = deck({ playing: true, position: r.state.A.position + 8, volume: 0, ...over });
      return r;
    };

    it('says how far apart the speeds are and which way to slide', () => {
      const r = cue({ tempo: -0.4 });
      r.run(4);
      expect(hints(r).at(-1)).toBe('Deck B 0.4% too slow: tempo slider right.');
    });

    it('with the speeds matched, says how far apart the kicks are and which way to move the record (a nudge would sync it)', () => {
      const r = cue({});
      r.state.B.position += 0.125;
      r.run(8); // the kicks are judged once both clocks settle after B's start
      expect(hints(r).at(-1)).toBe('Deck B 125 ms ahead: hold its record back.');
      expect(r.names()).not.toContain('marsta');
    });

    it('counts a nudge as synced: no hold bar, no Marsta!, and the guide says Synced once locked', () => {
      const r = cue({ tempo: 3, nudge: 3 });
      r.engine.note({ t: r.now(), deck: 'B', type: 'nudge' });
      r.state.B.position += 0.03; // 30 ms ahead, inside the 1/8-beat hold
      r.run(8);
      const last = r.events.filter((e) => e.type === 'progress').at(-1);
      const bar = last?.type === 'progress' ? last.items.find((p) => p.id === 'marsta') : undefined;
      expect(bar?.value).toBe(0);
      expect(bar?.hint).toMatch(/^Deck B \d+ ms ahead: hold ,$/);
      r.state.B = { ...r.state.B, tempo: 0, nudge: 0, position: r.state.B.position - 0.03 };
      r.run(8);
      expect(hints(r).at(-1)).toBe('Synced! Nudged: no Marsta.');
      expect(r.names()).not.toContain('marsta');
    });

    it('scores Marsta! again once the slider leaves the match after a nudge and the DJ matches by hand', () => {
      const r = cue({});
      r.engine.note({ t: r.now(), deck: 'B', type: 'nudge' });
      r.run(8);
      expect(r.names()).not.toContain('marsta');
      r.state.B.tempo = 2;
      r.engine.note({ t: r.now(), deck: 'B', type: 'tempo' });
      r.run(1);
      r.state.B.tempo = 0;
      r.engine.note({ t: r.now(), deck: 'B', type: 'tempo' });
      r.run(8);
      expect(r.names()).toContain('marsta');
    });

    it('reads the speeds without a held nudge, so it stays live while nudging', () => {
      const r = cue({ tempo: 3, nudge: 3 });
      r.state.B.position -= 0.1;
      r.run(8);
      expect(hints(r).at(-1)).toBe('Deck B 100 ms behind: hold .');
    });

    it('stays quiet when the speeds are far apart and once the match holds', () => {
      const far = cue({ tempo: 5 });
      far.run(4);
      expect(hints(far)).toEqual([]);
      const held = cue({});
      held.run(8);
      // Once the match holds, its bar fills and just says it's locked.
      expect(hints(held).every((h) => h === 'Locked.')).toBe(true);
    });

    it('still guides the kicks after a Sync', () => {
      const r = cue({});
      r.engine.note({ t: r.now(), deck: 'B', type: 'sync' });
      r.state.B.position += 0.1;
      r.run(8);
      expect(hints(r).at(-1)).toBe('Deck B 100 ms ahead: hold ,');
    });

    it('keeps guiding after a Sync through the last nudges, then says it is locked but won\'t score', () => {
      const r = cue({});
      r.engine.note({ t: r.now(), deck: 'B', type: 'sync' });
      r.state.B.position += 0.05; // 1/10 beat: inside Marsta!'s 1/8, outside the 1/16 lock
      r.run(8);
      expect(hints(r).at(-1)).toBe('Deck B 50 ms ahead: hold ,');
      r.state.B.position -= 0.05;
      r.run(1); // 2 beats in the spot: not held long enough yet
      expect(hints(r).at(-1)).toBe('Hold it there.');
      r.run(1.2); // past 4 beats
      expect(hints(r).at(-1)).toBe('Synced! No Marsta.');
      expect(r.names()).not.toContain('marsta');
    });

    it('never says locked while a nudge sweeps the kicks past the spot, only once they hold there 4 beats', () => {
      const r = cue({});
      r.engine.note({ t: r.now(), deck: 'B', type: 'sync' });
      r.state.B.position += 0.06;
      r.run(4);
      // Hold , : B slows 3% and its kicks sweep from 60 ms ahead, through the spot, to 60 ms behind.
      r.state.B = { ...r.state.B, tempo: -3, nudge: -3 };
      r.run(4, () => { r.state.B.position -= 0.03 * STEP; });
      expect(hints(r).some((h) => h === 'Locked.' || h?.startsWith('Synced!'))).toBe(false);
      // Let go 10 ms ahead... then put it on the spot and leave it: 2 beats is not enough, 4 is.
      r.state.B = { ...r.state.B, tempo: 0, nudge: 0, position: r.state.A.position + 8 };
      r.run(1);
      expect(hints(r).at(-1)).toBe('Hold it there.');
      r.run(1.2);
      expect(hints(r).at(-1)).toBe('Synced! Nudged: no Marsta.');
    });

    it('a push on the record that passes through the spot is no lock', () => {
      const r = cue({});
      r.state.B.position += 0.05;
      r.run(4);
      // Swept from 50 ms ahead to 50 ms behind over one beat.
      r.run(0.5, () => { r.state.B.position -= 0.1 / 15; });
      r.run(1);
      expect(hints(r).some((h) => h === 'Locked.')).toBe(false);
    });

    it('guides with both decks heard and no line open (after a bail)', () => {
      const r = rig();
      r.run(2);
      // B comes in 0.3 beat off: Minging! after a bar, then both stay up.
      r.state.B = deck({ playing: true, position: 0.15, eq: { low: -1, mid: 0, high: 0 } });
      r.state.crossfader = 0;
      r.run(9);
      expect(r.events.some((e) => e.type === 'bail')).toBe(true);
      r.run(1);
      expect(hints(r).at(-1)).toBe('Deck B 150 ms ahead: hold ,');
    });
  });

  describe('stars', () => {
    const starsOf = (r: ReturnType<typeof rig>, key: string) => {
      let stars: number | undefined;
      for (const e of r.events) if (e.type === 'trick') for (const x of e.entries) if (x.key === key) stars = x.stars;
      return stars;
    };
    /** Drops B from its cue when A reaches `at` seconds (beat = at × 2). */
    function dropAt(at: number, lowsUp = false) {
      const r = rig();
      r.run(at - 0.02);
      r.state.crossfader = 0;
      if (!lowsUp) r.state.A.eq.low = -1;
      r.state.B = deck({ playing: false, position: 0, cue: 0 });
      r.run(0.02);
      r.state.B.playing = true;
      r.engine.note({ t: r.now(), deck: 'B', type: 'play' });
      return r;
    }

    it('rates Drop! by where it lands: a beat, a bar, a new 8-bar section', () => {
      const beat = dropAt(1.5); // beat 3
      beat.run(1);
      expect(starsOf(beat, 'drop')).toBe(1);
      const bar = dropAt(2); // beat 4: a bar starts
      bar.run(1);
      expect(starsOf(bar, 'drop')).toBe(2);
      const section = dropAt(16); // beat 32: a new 8-bar section
      section.run(1);
      expect(starsOf(section, 'drop')).toBe(3);
      // Peng! is that ★★★'s own rule, so it doesn't add on top.
      const drop = section.events.find((e) => e.type === 'trick' && e.entries[0].key === 'drop');
      expect(drop?.type === 'trick' && drop.entries[0].mods).not.toContain('peng');
    });

    it('turns a ★★★ Drop! with both basses up for a bar into a Dabbul Drop!, in its place', () => {
      const r = dropAt(16, true);
      r.run(3);
      expect(r.names()).toEqual(expect.arrayContaining(['drop', 'dabbul']));
      const dabbul = r.events.find((e) => e.type === 'trick' && e.entries[0].key === 'dabbul');
      expect(dabbul).toMatchObject({ replaced: ['drop'] });
      expect(dabbul?.type === 'trick' && dabbul.line.map((e) => e.key)).not.toContain('drop');
      expect(dabbul?.type === 'trick' && dabbul.entries[0].stars).toBeUndefined();
    });

    it('rates Blenda! up as it goes: a bar together with a Low down, then 3 bars; ★★★ only for a phrase blend', () => {
      const r = rig();
      r.run(4); // beat 8: not a section start
      r.state.B = deck({ playing: true, position: r.state.A.position });
      r.state.crossfader = 0;
      r.run(2.2);
      expect(starsOf(r, 'blenda')).toBeUndefined(); // both basses up: no blend
      r.state.A.eq.low = -1;
      r.run(2.2);
      expect(starsOf(r, 'blenda')).toBe(1);
      r.run(4);
      expect(starsOf(r, 'blenda')).toBe(2);
      r.run(12); // 8 bars and more, but it didn't start on a section
      expect(starsOf(r, 'blenda')).toBe(2);
    });

    it('gives ★★★ Blenda! for a blend started on a section start and held 8 bars', () => {
      const r = rig();
      r.state.A.eq.low = -1;
      r.run(16 - 1 / 30); // the old track's next section starts at beat 32
      r.state.B = deck({ playing: true, position: r.state.A.position });
      r.state.crossfader = 0;
      r.run(15);
      expect(starsOf(r, 'blenda')).toBe(2);
      r.run(1.2);
      expect(starsOf(r, 'blenda')).toBe(3);
    });

    /** Fades A out and B in with the crossfader over `beats`; B `fast` (a fraction) faster than A. */
    function fade(beats: number, fast = 0) {
      const r = rig();
      r.run(4);
      r.state.B = deck({ playing: true, position: r.state.A.position, tempo: fast * 100, eq: { low: -1, mid: 0, high: 0 } });
      r.state.crossfader = -0.9;
      r.run(beats / 2, (p) => (r.state.crossfader = -0.9 + 1.9 * p));
      r.run(3);
      return r;
    }

    it('rates Raida!: unmatched, matched, matched over 2 bars', () => {
      const loose = fade(5, 0.03);
      expect(loose.events.some((e) => e.type === 'bail')).toBe(false);
      expect(starsOf(loose, 'raida')).toBe(1);
      expect(starsOf(fade(5), 'raida')).toBe(2);
      expect(starsOf(fade(10), 'raida')).toBe(3);
    });

    it('still bails an unmatched mix that stops fading', () => {
      const r = rig();
      r.run(4);
      r.state.B = deck({ playing: true, position: r.state.A.position, tempo: 3 });
      r.state.crossfader = 0;
      r.run(4);
      expect(r.events.find((e) => e.type === 'bail')).toMatchObject({ id: 'minging' });
    });

    it('rates Kat! by how fast and how tight the cut is', () => {
      const cut = (took: number) => {
        const r = rig();
        r.run(2);
        r.state.B = deck({ playing: true, position: 0.0 });
        r.state.crossfader = -0.95;
        r.run(1.5);
        // Samples come every STEP: shift A's grid half a step so its beat 8 falls mid-frame, and start the cut so it
        // crosses the middle right there.
        r.state.A.position += STEP / 2;
        const frames = Math.round(took / STEP);
        r.run(4 - STEP / 2 - r.now() - (frames / 2) * STEP);
        r.run(frames * STEP - 1e-9, (p) => (r.state.crossfader = -0.95 + 1.95 * p));
        r.state.crossfader = 1;
        r.run(3);
        return starsOf(r, 'kat');
      };
      expect(cut(4 * STEP)).toBe(1);
      expect(cut(STEP)).toBe(3);
    });
  });

  describe('progress', () => {
    const progressOf = (r: ReturnType<typeof rig>, key: string) =>
      r.events.flatMap((e) => (e.type === 'progress' ? e.items.filter((p) => p.key === key) : []));

    it('shows a fade moving toward its stars, then clears once it lands', () => {
      const r = rig();
      r.run(4);
      r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
      r.state.crossfader = -0.9;
      r.run(5, (p) => (r.state.crossfader = -0.9 + 1.9 * p));
      const fade = progressOf(r, 'raida');
      expect(fade.length).toBeGreaterThan(4);
      expect(fade.at(-1)!.value).toBeGreaterThan(fade[0].value);
      expect(fade[0].marks).toEqual([{ at: 4, stars: 2 }, { at: 8, stars: 3 }]);
      r.run(3);
      const last = r.events.filter((e) => e.type === 'progress').at(-1);
      expect(last?.type === 'progress' && last.items.some((p) => p.key === 'raida')).toBe(false);
    });

    it('drops the fade bar while the crossfader rests in the middle, rather than leave it full', () => {
      const r = rig();
      r.run(4);
      r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
      r.run(1, (p) => (r.state.crossfader = -1 + p)); // to the middle, then a long blend there
      r.run(1);
      expect(progressOf(r, 'raida').length).toBeGreaterThan(0);
      r.run(8);
      const last = r.events.filter((e) => e.type === 'progress').at(-1);
      expect(last?.type === 'progress' && last.items.some((p) => p.key === 'raida')).toBe(false);
      // The ride goes on: the bar's back, and the Raida! still lands.
      r.run(3, (p) => (r.state.crossfader = p));
      expect(progressOf(r, 'raida').length).toBeGreaterThan(0);
      r.run(3);
      expect(r.names()).toContain('raida');
    });

    it("shows no Wosha! bar for a quick Low drop left part way down (a blend's bass drop, not a wash)", () => {
      const r = rig();
      r.run(2);
      r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
      r.state.crossfader = 0;
      r.run(1);
      r.run(0.3, (p) => (r.state.A.eq.low = -0.5 * p)); // a quick drag part way down, left there
      r.run(45);
      expect(progressOf(r, 'wosha:low')).toEqual([]);
    });

    it('counts a blend through its three stars', () => {
      const r = rig();
      r.run(4);
      r.state.B = deck({ playing: true, position: r.state.A.position });
      r.state.crossfader = 0;
      r.state.A.eq.low = -1;
      r.run(4);
      const blend = progressOf(r, 'blenda');
      expect(blend.at(-1)!.value).toBeGreaterThan(7);
      expect(blend[0].marks).toEqual([{ at: 4, stars: 1 }, { at: 12, stars: 2 }]); // not on a section: no ★★★ tick
      expect(blend.every((p) => !p.hint)).toBe(true); // the bar alone, no helper line
    });
  });

  it('drops a line whose new deck goes out again before the old one leaves, naming that deck', () => {
    const r = rig();
    r.run(2);
    r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(1);
    expect(r.events.find((e) => e.type === 'open')).toEqual({ type: 'open', out: 'A', in: 'B' });
    r.state.crossfader = -1; // B out again
    r.run(3);
    expect(r.events.find((e) => e.type === 'cancel')).toEqual({ type: 'cancel', back: 'B' });
  });

  describe('helpers', () => {
    const hintsOf = (r: ReturnType<typeof rig>, id: string) =>
      r.events.flatMap((e) => (e.type === 'progress' ? e.items.filter((p) => p.id === id).map((p) => p.hint) : []));


    it('shows a fade under way as a bar with no helper line', () => {
      const r = rig();
      r.run(4);
      r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
      r.state.crossfader = -0.9;
      r.run(4, (p) => (r.state.crossfader = -0.9 + 1.2 * p));
      expect(hintsOf(r, 'raida').length).toBeGreaterThan(0);
      expect(hintsOf(r, 'raida').every((h) => h === undefined)).toBe(true); // the bar alone, no helper line
    });

    it('shows no Drop! tip, even when the coach called it', () => {
      const r = rig();
      r.engine.setCall({ id: 'drop' });
      r.run(2);
      r.state.B = deck({ playing: false, position: 0, cue: 0 });
      r.state.crossfader = 0;
      r.run(0.5);
      expect(hintsOf(r, 'drop')).toEqual([]);
    });

    it('shows no Kat! helper, even when the coach called it', () => {
      const r = rig();
      r.engine.note({ t: r.now(), deck: 'B', type: 'load' });
      r.engine.setCall({ id: 'kat' });
      r.run(2);
      r.state.B = deck({ playing: true, position: r.state.A.position });
      r.run(10);
      expect(hintsOf(r, 'kat')).toEqual([]);
    });

    it('shows no Swop! tip, even when the coach called it', () => {
      const r = rig();
      r.engine.setCall({ id: 'swop', band: 'low' });
      r.run(2);
      r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
      r.state.crossfader = 0;
      r.run(1);
      expect(hintsOf(r, 'swop')).toEqual([]);
    });

    it('tells a wash to go slowly, and when it goes too fast', () => {
      const r = rig();
      r.run(2);
      r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
      r.state.crossfader = 0;
      r.run(1);
      r.run(2, (p) => (r.state.A.eq.high = -0.4 * p));
      expect(hintsOf(r, 'wosha')).toContain('Slowly, all the way down.');
      r.run(0.2, () => (r.state.A.eq.high = -0.65)); // a jump of 0.25 in a beat, still turning
      r.run(0.3, (p) => (r.state.A.eq.high = -0.65 - 0.03 * p));
      expect(hintsOf(r, 'wosha').at(-1)).toBe('Too fast: turn it back up.');
    });

    it('says how late a missed Chop! cut was', () => {
      const r = rig();
      r.run(2);
      r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
      r.state.crossfader = 0;
      r.run(2 - (r.now() % 0.5) + 0.5); // on a beat
      // Two kills of A's highs, each 100 ms after a beat (outside ±80 ms).
      for (let i = 0; i < 2; i++) {
        r.run(0.1);
        r.state.A.eq.high = -1;
        r.run(0.2);
        r.state.A.eq.high = 0;
        r.run(0.7);
      }
      expect(hintsOf(r, 'chop').some((h) => /^1\d\d ms late\.$/.test(h ?? ''))).toBe(true);
    });

    it('says a Chop! cut too slow to count is too slow (Nico: a glide or slow turn showed nothing)', () => {
      const r = rig();
      r.run(2);
      r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
      r.state.crossfader = 0;
      r.run(2 - (r.now() % 0.5) + 0.5); // on a beat
      // Two turns of A's highs from Flat to the bottom over 0.3 s, each landing on a beat: no kill, too slow.
      for (let i = 0; i < 2; i++) {
        r.run(0.3, (p) => (r.state.A.eq.high = -p));
        r.state.A.eq.high = -1;
        r.run(0.2);
        r.state.A.eq.high = 0;
        r.run(0.5);
      }
      expect(hintsOf(r, 'chop').at(-1)).toMatch(/^Too slow: snap it \((Alt\+|⌥)U\)\.$/);
      expect(r.names().some((n) => n.startsWith('chop'))).toBe(false);
    });

    it('says to cut the old deck after a spin back', () => {
      const r = rig();
      r.run(2);
      r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
      r.state.crossfader = 0;
      r.run(1);
      r.engine.note({ t: r.now(), deck: 'A', type: 'scratch', delta: -2 });
      r.run(0.1);
      expect(hintsOf(r, 'backwud')).toContain('Cut deck A within 2 beats.');
    });

    it('says when to let go while the new deck is scratched in', () => {
      const r = rig();
      r.run(2);
      r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
      r.state.crossfader = 0;
      r.run(1);
      r.engine.note({ t: r.now(), deck: 'B', type: 'scratch', delta: 0.1 });
      r.run(0.1);
      expect(hintsOf(r, 'scratcha')).toContain('Let go when the playhead turns blue.');
    });
  });
});

