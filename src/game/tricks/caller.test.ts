import { describe, expect, it } from 'vitest';
import { candidates, createTrickCaller, GAP_BARS, GRACE_BEATS, MISSED_SECONDS, TRANSITIONS, WARMUP_BARS, WINDOW_BARS, type CallView } from './caller';
import { createTrickEngine, type TrickEvent } from './engine';
import { addTrick, CALL_HEAT, CALL_MULT, landLine, STAR_MULT } from './scoring';
import type { DeckSnap, Snapshot } from './signals';

const BPM = 120; // a bar every 2 s
const BAR = 2;
const STEP = 1 / 30;

function deck(over: Partial<DeckSnap> = {}): DeckSnap {
  return {
    playing: true, position: 0, cue: 0, bpm: BPM, beatOffset: 0, tempo: 0, key: null,
    volume: 1, eq: { low: 0, mid: 0, high: 0 }, ...over,
  };
}

/** A deck rolling in the headphones: playing, fader down. */
const cued = (over: Partial<DeckSnap> = {}) => deck({ playing: true, volume: 0, ...over });

/** The engine and the caller wired as the app wires them. */
function rig(random = () => 0) {
  const views: CallView[] = [];
  /** Deck A's beat when each view came. */
  const beatsAt: number[] = [];
  const events: TrickEvent[] = [];
  const caller = createTrickCaller({
    random,
    onChange: (v) => {
      views.push(v);
      beatsAt.push(state.A.position / 0.5);
      engine.setCall(v.status === 'open' ? v.call : null);
    },
  });
  const engine = createTrickEngine((e) => {
    events.push(e);
    caller.trick(e);
  });
  let t = 0;
  const state = { A: deck(), B: deck({ playing: false }), crossfader: -1, level: 0.3 };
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
      t += STEP;
      for (const d of [state.A, state.B]) if (d.playing) d.position += STEP * (1 + d.tempo / 100);
      each?.(Math.min(1, (t - start) / seconds));
      const s = snap();
      engine.sample(s);
      caller.sample(s);
    }
  };
  const view = () => caller.view();
  return { caller, engine, events, views, beatsAt, state, run, view, now: () => t };
}

describe('trick caller', () => {
  it('waits for the warm-up, then calls a trick on a downbeat', () => {
    const r = rig();
    r.state.B = cued();
    r.run(WARMUP_BARS * BAR - 0.5);
    expect(r.view().status).toBeNull();
    r.run(1.5);
    expect(r.view().status).toBe('open');
    expect(r.view().barsLeft).toBe(WINDOW_BARS);
    // B rolls in the headphones, so a way to bring it in is on the list.
    expect(['drop', 'dabbul', 'scratcha', 'raida', 'blenda', 'backwud', 'kat', 'swop', 'wosha', 'chop']).toContain(r.view().call?.id);
    // The call fell on the start of a bar of A.
    const opened = r.views.findIndex((v) => v.status === 'open');
    const beat = r.beatsAt[opened] % 4;
    expect(Math.min(beat, 4 - beat)).toBeLessThan(0.1);
  });

  it('counts the bars down, gives a last chance, says when time is up, then waits a gap before the next', () => {
    const r = rig();
    r.state.B = cued();
    r.run(WARMUP_BARS * BAR + 1);
    expect(r.view().status).toBe('open');
    r.run(4 * BAR);
    expect(r.view().barsLeft).toBe(WINDOW_BARS - 4);
    r.run((WINDOW_BARS - 4) * BAR);
    // The window's last downbeat: still open, a last chance.
    expect(r.view()).toMatchObject({ status: 'open', barsLeft: 0 });
    r.run((GRACE_BEATS / 4) * BAR);
    // Then it says so for a moment rather than vanishing.
    expect(r.view()).toMatchObject({ status: 'missed', call: { id: expect.any(String) } });
    r.run(MISSED_SECONDS + 0.1);
    expect(r.view().status).toBeNull();
    r.run((GAP_BARS[0] - 1) * BAR - MISSED_SECONDS - 0.2);
    expect(r.view().status).toBeNull();
    // random() = 0: the shortest gap.
    r.run(2 * BAR);
    expect(r.view().status).toBe('open');
  });

  it('counts a Kat! cut right on the window\'s last downbeat as the call', () => {
    const r = rig();
    r.run(1);
    // Both decks in a matched blend, B's bass out.
    r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = 0;
    r.run(0.5);
    r.caller.request({ id: 'kat' });
    expect(r.view().call?.id).toBe('kat');
    // The bars run out...
    for (let i = 0; r.view().status === 'open' && r.view().barsLeft > 0 && i < 2000; i++) r.run(STEP);
    expect(r.view().status).toBe('open');
    // ...and on the next beat the DJ snaps across.
    const next = Math.ceil(r.state.A.position / 0.5 + 0.01) * 0.5;
    r.run(next - r.state.A.position - STEP / 2);
    r.state.crossfader = 1;
    r.run(1);
    const kat = r.events.flatMap((e) => (e.type === 'trick' ? e.entries : [])).find((x) => x.id === 'kat');
    expect(kat).toMatchObject({ called: true });
    expect(r.view()).toMatchObject({ status: 'landed', call: { id: 'kat' } });
  });

  it('keeps the window open while the called trick is under way', () => {
    const r = rig();
    r.run(1);
    r.caller.request({ id: 'raida' });
    r.run((WINDOW_BARS - 1) * BAR);
    // B comes in and the crossfader starts a slow ride across: Raida! under way when the bars run out.
    r.state.B = deck({ playing: true, position: r.state.A.position, eq: { low: -1, mid: 0, high: 0 } });
    r.state.crossfader = -1;
    r.run(4 * BAR, (p) => (r.state.crossfader = -1 + 2 * p));
    expect(r.view().status).not.toBe('missed');
    expect(r.events.flatMap((e) => (e.type === 'trick' ? e.entries : [])).find((x) => x.id === 'raida')).toMatchObject({ called: true });
  });

  it('with the tempos apart, calls at random (Marsta! one option, others say "match first"), and pays the boost', () => {
    // Other rolls call other tricks, led by the match-first step.
    const ids = new Set<string>();
    for (const roll of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const o = rig(() => roll);
      o.state.B = cued({ bpm: 126 });
      o.run(WARMUP_BARS * BAR + 1);
      ids.add(o.view().call!.id);
      if (o.view().call!.id !== 'marsta') expect(o.view().matchFirst).toBe(true);
    }
    expect([...ids].some((id) => id !== 'marsta')).toBe(true);
    // Roll 0 picks the first option: Marsta!.
    const r = rig();
    r.state.B = cued({ bpm: 126 });
    r.engine.note({ t: 0, deck: 'B', type: 'load' });
    r.run(WARMUP_BARS * BAR + 1);
    expect(r.view().call).toEqual({ id: 'marsta', out: 'A', in: 'B' });
    expect(r.view().matchFirst).toBeUndefined();
    // Matched by hand on the tempo slider, then brought in.
    r.state.B.tempo = (120 / 126 - 1) * 100;
    r.engine.note({ t: r.now(), deck: 'B', type: 'tempo' });
    r.run(1);
    // On A's beat, then held for a bar once the clocks settle.
    r.state.B.playing = true;
    r.state.B.position = (r.state.A.position * 120) / 126;
    r.state.B.eq.low = -1;
    r.state.crossfader = 0;
    r.run(9);
    const trick = r.events.find((e) => e.type === 'trick' && e.entries[0].key === 'marsta');
    const marsta = trick?.type === 'trick' ? trick.entries[0] : null;
    expect(marsta).toMatchObject({ key: 'marsta', called: true, points: 600 * CALL_MULT * STAR_MULT[marsta!.stars!] });
    // Blenda! is in the line too, which makes Proper Old Skool!: no combo is left part-done to call next.
    expect(r.view()).toMatchObject({ status: 'landed', call: { id: 'marsta' } });
  });

  it('after a Drop!, calls the Backwud! that finishes Pull Up!, with its checklist, and drops it when the line ends', () => {
    const r = rig();
    r.run(1.98);
    r.state.crossfader = 0;
    r.state.A.eq.low = -1;
    r.state.B = deck({ playing: false, position: 0, cue: 0 });
    r.run(0.02);
    r.state.B.playing = true;
    r.engine.note({ t: r.now(), deck: 'B', type: 'play' });
    r.run(0.2);
    // Several combos start with a Drop! only in Pull Up!: its one part left is the call.
    expect(r.view()).toMatchObject({ status: 'open', call: { id: 'backwud', combo: 'pull-up', out: 'A', in: 'B' } });
    expect(r.view().combo).toEqual({ id: 'pull-up', name: 'Pull Up!', steps: [{ label: 'Backwud!', done: false }, { label: 'Drop!', done: true }] });
    // B goes away again: the line is cancelled, so the combo can't finish.
    r.state.B.volume = 0;
    r.run(3);
    expect(r.view().status).toBeNull();
  });

  it('stays quiet while a lesson runs, and drops an open call when one starts', () => {
    const r = rig();
    r.state.B = cued();
    r.run(WARMUP_BARS * BAR + 1);
    expect(r.view().status).toBe('open');
    r.caller.setPaused(true);
    expect(r.view().status).toBeNull();
    r.run(80 * BAR);
    expect(r.view().status).toBeNull();
  });

  it('drops the call when the music stops, and on dismiss', () => {
    const r = rig();
    r.run(WARMUP_BARS * BAR + 1);
    r.state.A.playing = false;
    r.run(0.1);
    expect(r.view().status).toBeNull();
    const s = rig();
    s.run(WARMUP_BARS * BAR + 1);
    s.caller.dismiss();
    expect(s.view().status).toBeNull();
  });

  it('counts a called double drop in to the playing deck\'s next 8-bar section', () => {
    const r = rig();
    r.run(WARMUP_BARS * BAR + 1); // A is on beat 34: the next section starts on beat 64
    r.caller.request({ id: 'dabbul' });
    r.run(STEP);
    expect(r.view().call).toMatchObject({ id: 'dabbul', out: 'A', in: 'B' });
    expect(r.view().sectionIn).toBe(30);
    r.run(15 * BAR + 0.1);
    expect(r.view().sectionIn).toBe(2);
  });

  it('waits until both tracks have played a bar (Nico), however long one has played alone', () => {
    const r = rig();
    r.run(60 * BAR);
    expect(r.view().status).toBeNull();
    // B starts (in the headphones): a call comes on the first downbeat after it has played a bar.
    r.state.B = cued({ position: r.state.A.position });
    r.run(BAR - 0.3);
    expect(r.view().status).toBeNull();
    r.run(BAR + 0.4);
    expect(r.view().status).toBe('open');
  });

  it('drops the call when a deck loads another track, or its track is taken out', () => {
    const r = rig();
    r.state.B = cued();
    r.run(WARMUP_BARS * BAR + 1);
    expect(r.view().status).toBe('open');
    r.caller.note({ t: r.now(), deck: 'B', type: 'load' });
    expect(r.view().status).toBeNull();
    // A tapped call goes too when the track goes.
    r.caller.request({ id: 'raida' });
    expect(r.view().status).toBe('open');
    r.state.B = deck({ playing: false, bpm: null });
    r.run(0.1);
    expect(r.view().status).toBeNull();
  });

  it('makes no call without a track on both decks', () => {
    const r = rig();
    r.state.B = deck({ playing: false, bpm: null });
    r.run(60 * BAR);
    expect(r.view().status).toBeNull();
  });
});

describe('calls the DJ asks for', () => {
  it('calls a picked trick at once, and its window waits for music', () => {
    const r = rig();
    r.state.A.playing = false;
    r.run(0.5);
    expect(r.caller.request({ id: 'kat' })).toBe(true);
    expect(r.view()).toMatchObject({ status: 'open', call: { id: 'kat' }, barsLeft: WINDOW_BARS });
    // Stopped music doesn't end it, nor count it down.
    r.run(4 * BAR);
    expect(r.view()).toMatchObject({ status: 'open', barsLeft: WINDOW_BARS });
    r.state.A.playing = true;
    r.run(2 * BAR + 0.1);
    expect(r.view().barsLeft).toBe(WINDOW_BARS - 2);
  });

  it('gives a banded trick a band, and a combo its first part with the checklist', () => {
    const r = rig();
    r.run(1);
    r.caller.request({ id: 'swop' });
    expect(r.view().call?.band).toBeDefined();
    r.caller.request({ combo: 'pull-up' });
    const v = r.view();
    expect(v.call?.combo).toBe('pull-up');
    expect(v.combo?.steps.every((s) => !s.done)).toBe(true);
  });

  it('a tap on the coach calls something that fits the decks now', () => {
    const r = rig();
    r.run(1);
    r.caller.request();
    const v = r.view();
    expect(v.status).toBe('open');
    expect(candidates(
      { t: 1, decks: { A: deck(), B: deck({ playing: false }) }, crossfader: -1, level: 0.3 },
      { out: 'A', in: 'B', both: false }, new Set(),
    ).map((c) => c.id)).toContain(v.call?.id);
  });

  it('a tap always calls a transition, never Marsta!, whatever the dice', () => {
    for (const roll of [0, 0.2, 0.4, 0.6, 0.8, 0.99]) {
      for (const B of [deck({ playing: false }), deck({ playing: true, volume: 0 }), deck({ tempo: 4 }), deck({ playing: false, tempo: 4 })]) {
        const r = rig(() => roll);
        r.state.B = B;
        r.run(1);
        r.caller.request();
        expect(TRANSITIONS.has(r.view().call!.id)).toBe(true);
      }
      // Nothing loaded or heard yet: still a transition.
      const r = rig(() => roll);
      r.caller.request();
      expect(TRANSITIONS.has(r.view().call!.id)).toBe(true);
    }
  });

  it('with the tempos apart, a tap\'s call says to match them first until they do', () => {
    const r = rig();
    r.state.B = deck({ playing: false, tempo: 4 });
    r.run(1);
    r.caller.request();
    expect(r.view().call?.id).not.toBe('marsta');
    expect(r.view().matchFirst).toBe(true);
    r.state.B.tempo = 0;
    r.run(0.2);
    expect(r.view().matchFirst).toBeUndefined();
    // A Marsta! call is the match itself: no "match first" on it.
    r.state.B.tempo = 4;
    r.caller.request({ id: 'marsta' });
    expect(r.view().matchFirst).toBeUndefined();
  });

  it('on a Blenda! call, says to line up the kicks first while they flam over 1/8 beat apart', () => {
    const r = rig();
    r.state.B = deck({ playing: true, position: 0.1 }); // a fifth of a beat behind at 120 BPM
    r.run(1);
    r.caller.request({ id: 'blenda' });
    r.run(0.5);
    expect(r.view().kicksFirst).toBeUndefined(); // B's clock is still settling after its start
    r.run(7);
    expect(r.view().kicksFirst).toBe(true);
    r.state.B.position = r.state.A.position; // lined up (a jump: it settles again first)
    r.run(7);
    expect(r.view().kicksFirst).toBeUndefined();
  });

  it('stays quiet while a lesson runs', () => {
    const r = rig();
    r.caller.setPaused(true);
    expect(r.caller.request({ id: 'raida' })).toBe(false);
    expect(r.view().status).toBeNull();
  });
});

describe('candidates', () => {
  const snap = (A: Partial<DeckSnap>, B: Partial<DeckSnap>): Snapshot =>
    ({ t: 0, decks: { A: deck(A), B: deck(B) }, crossfader: 0, level: 0.3 });

  it('mid-mix: swaps only on bands the old track still has up and the new one has down', () => {
    const list = candidates(snap({}, { eq: { low: -1, mid: 0, high: -1 } }), { out: 'A', in: 'B', both: true }, new Set());
    const swaps = list.filter((c) => c.id === 'swop').map((c) => c.band);
    expect(swaps.sort()).toEqual(['high', 'low']);
    expect(list.some((c) => c.id === 'drop')).toBe(false);
  });

  it('leaves out what the line already holds', () => {
    const list = candidates(snap({}, { eq: { low: -1, mid: 0, high: 0 } }), { out: 'A', in: 'B', both: true }, new Set(['swop:low', 'blenda']));
    expect(list.some((c) => c.id === 'swop')).toBe(false);
    expect(list.some((c) => c.id === 'blenda')).toBe(false);
  });

  it('with the tempos apart offers only Marsta! when strict, else Marsta! as one option among what fits once matched', () => {
    const apart = snap({}, { playing: false, tempo: 4 });
    const sides = { out: 'A', in: 'B', both: false } as const;
    expect(candidates(apart, sides, new Set())).toEqual([{ id: 'marsta' }]);
    const even = candidates(apart, sides, new Set(), { evenIfApart: true }).map((c) => c.id);
    expect(even).toEqual(expect.arrayContaining(['marsta', 'drop', 'kat', 'raida']));
    // Matched: nothing to match, so no Marsta!.
    expect(candidates(snap({}, { playing: false }), sides, new Set(), { evenIfApart: true }).map((c) => c.id)).not.toContain('marsta');
  });

  it('offers a drop or a double drop whether the new track is stopped or rolls, a scratch-in only while it rolls', () => {
    const stopped = candidates(snap({}, { playing: false }), { out: 'A', in: 'B', both: false }, new Set());
    const rolling = candidates(snap({}, { playing: true, volume: 0 }), { out: 'A', in: 'B', both: false }, new Set());
    expect(stopped.map((c) => c.id)).toEqual(expect.arrayContaining(['drop', 'dabbul']));
    expect(stopped.some((c) => c.id === 'scratcha')).toBe(false);
    expect(rolling.map((c) => c.id)).toEqual(expect.arrayContaining(['drop', 'dabbul', 'scratcha']));
  });

  it('on a mid swap with both Lows up, says to kill the other deck\'s Low first until one is down', () => {
    const r = rig();
    r.state.B = cued();
    r.run(1);
    r.caller.request({ id: 'swop', band: 'mid' });
    expect(r.view().lowFirst).toBe(true);
    r.state.B.eq.low = -1;
    r.run(0.1);
    expect(r.view().lowFirst).toBeUndefined();
    // A Low swap, a cut or a double drop needs nothing first.
    r.state.B.eq.low = 0;
    for (const ask of [{ id: 'swop', band: 'low' }, { id: 'kat' }, { id: 'dabbul' }, { id: 'raida' }] as const) {
      r.caller.request(ask);
      expect(r.view().lowFirst).toBeUndefined();
    }
  });

  it('on a drop call while the other deck rolls, says to stop it on a beat first until it does', () => {
    const r = rig();
    r.state.B = cued();
    r.run(1);
    r.caller.request({ id: 'drop' });
    expect(r.view().cueFirst).toBe(true);
    r.state.B.playing = false;
    r.run(0.1);
    expect(r.view().cueFirst).toBeUndefined();
  });
});

describe('call boost', () => {
  it('multiplies the called trick and adds heat when its line banks', () => {
    const [plain] = addTrick([], 'swop', 'low', []);
    const [called] = addTrick([], 'swop', 'low', [], new Set(), true);
    expect(called.points).toBe(plain.points * CALL_MULT);
    expect(called.called).toBe(true);
    expect(landLine([called], 0, []).heatGain - landLine([plain], 0, []).heatGain).toBe(CALL_HEAT);
  });
});
