import { describe, expect, it, vi } from 'vitest';
import { BOO_LIMIT, createBattle, dareFor, LIVES, MIX_CAP, NASTY_BOOS, pickOptions, type BattleHands, type BattleTrack, type BattleView } from './battle';
import type { DeckId, DeckSnap, Snapshot } from '../tricks/signals';
import type { TrickEvent } from '../tricks/engine';
import { tierFor, type LineEntry } from '../tricks/scoring';

const deck = (over: Partial<DeckSnap> = {}): DeckSnap => ({
  playing: false, position: 0, duration: 180, cue: 0, bpm: 120, beatOffset: 0, tempo: 0, key: '8A', volume: 1,
  eq: { low: 0.5, mid: 0.5, high: 0.5 }, ...over,
});
const snap = (t: number, A: Partial<DeckSnap> = {}, B: Partial<DeckSnap> = {}): Snapshot => ({
  t, decks: { A: deck(A), B: deck(B) }, crossfader: 0.5, level: 0.3,
});

const TRACKS: BattleTrack[] = [
  { id: 'easy', title: 'Easy one', bpm: 121, key: '8A' },
  { id: 'tricky', title: 'Tricky one', bpm: 126, key: '9A' },
  { id: 'dare', title: 'Dare one', bpm: 130, key: '2B' },
  { id: 'far', title: 'Too far', bpm: 170, key: '8A' },
  { id: 'nobpm', title: 'No BPM', bpm: null },
];

function setup(coin: DeckId = 'A') {
  const hands = {
    tracks: () => TRACKS,
    load: vi.fn(), park: vi.fn(), takeOver: vi.fn(), stopAll: vi.fn(), sound: vi.fn(),
  } satisfies BattleHands;
  let view: BattleView | null = null;
  const battle = createBattle({ hands, coin: () => coin, random: () => 0, onChange: (v) => (view = v) });
  return { battle, hands, view: () => view as unknown as BattleView };
}

const land = (total: number, tier = 0): TrickEvent => ({ type: 'land', line: [], total, heatGain: 10, heat: tier, tier: tierFor(tier), score: total });
const entry = (over: Partial<LineEntry>): LineEntry => ({ key: 'raida', kind: 'trick', id: 'raida', name: 'Raida!', points: 100, mods: [], repeat: 1, ...over });

/** A battle with A's track playing and B mixing `pick` in. */
function toMix(pick = 'easy') {
  const s = setup('A');
  s.battle.start({ A: 'Nico', B: 'Dad' });
  s.battle.sample(snap(1, { playing: true }));
  expect(s.battle.choose(pick)).toBe(true);
  s.battle.go();
  return s;
}

describe('dareFor', () => {
  it('is Easy for a close tempo and a fitting key', () => expect(dareFor(120, '8A', 121, '9A').name).toBe('Easy'));
  it('is Tricky for a 3-6% gap', () => expect(dareFor(120, '8A', 126, '8A').name).toBe('Tricky'));
  it('is Dare for a big gap and a clashing key', () => expect(dareFor(120, '8A', 130, '2B')).toMatchObject({ name: 'Dare', mult: 1.5 }));
  it('ignores unknown keys', () => expect(dareFor(120, null, 121, '2B').name).toBe('Easy'));
});

describe('pickOptions', () => {
  it('blocks played, out-of-reach and unread tracks: easiest first, blocked last by title', () => {
    const list = pickOptions(TRACKS, 120, '8A', new Set(['tricky']));
    expect(list.map((o) => [o.track.id, o.blocked ?? null])).toEqual([
      ['easy', null], ['dare', null], ['nobpm', 'bpm'], ['far', 'reach'], ['tricky', 'played'],
    ]);
  });
});

describe('createBattle: Co-op', () => {
  it('opens with the coin, then the opener picks once their track plays', () => {
    const { battle, view } = setup('B');
    battle.start({ A: 'Nico', B: 'Dad' });
    expect(view()).toMatchObject({ phase: 'opening', turn: 'B' });
    battle.sample(snap(1, {}, { playing: true }));
    expect(view()).toMatchObject({ phase: 'pick', picker: 'B', mixer: 'A', turn: 'B' });
  });

  it('loads the pick on the mixer\'s deck and waits for Go', () => {
    const { battle, hands, view } = setup('A');
    battle.start({ A: 'Nico', B: 'Dad' });
    battle.sample(snap(1, { playing: true }));
    expect(battle.choose('far')).toBe(false);
    expect(battle.choose('tricky')).toBe(true);
    expect(hands.load).toHaveBeenCalledWith('B', 'tricky');
    expect(view()).toMatchObject({ phase: 'handover', turn: 'B', pick: { title: 'Tricky one' } });
    battle.go();
    expect(view().phase).toBe('mix');
  });

  it('lets the coach pick when time runs out', () => {
    const { battle, hands, view } = setup('A');
    battle.start({ A: 'Nico', B: 'Dad' });
    battle.sample(snap(1, { playing: true }));
    battle.sample(snap(32, { playing: true }));
    expect(hands.load).toHaveBeenCalledWith('B', 'easy');
    expect(view().phase).toBe('handover');
  });

  it('scores a banked mix with the Dare, then the mixer picks', () => {
    const { battle, view } = toMix('dare');
    battle.trick({ type: 'open', out: 'A', in: 'B' });
    battle.trick(land(400));
    expect(view().players.B).toMatchObject({ points: 600, mixes: 1 });
    expect(view()).toMatchObject({ phase: 'pick', picker: 'B', mixer: 'A', mixesDone: 1 });
  });

  it('counts a bare takeover as a mix', () => {
    const { battle, view } = toMix();
    battle.sample(snap(2, { playing: false }, { playing: true }));
    battle.sample(snap(7, { playing: false }, { playing: true }));
    expect(view()).toMatchObject({ phase: 'pick', picker: 'B' });
    expect(view().players.B.mixes).toBe(1);
  });

  it('costs a life for a Nasty and parks the deck while the old track plays on', () => {
    const { battle, hands, view } = toMix();
    battle.sample(snap(2, { playing: true }, { playing: true }));
    battle.trick({ type: 'bail', id: 'rank', lost: 0, heat: 0, tier: tierFor(0) });
    expect(hands.park).toHaveBeenCalledWith('B');
    expect(view()).toMatchObject({ phase: 'mix', nasty: { deck: 'B', id: 'rank', lives: LIVES - 1 } });
  });

  it('plays the new track in when the old one ran out, and it picks next', () => {
    const { battle, hands, view } = toMix();
    battle.sample(snap(2, { playing: false, position: 180 }, { playing: false }));
    battle.trick({ type: 'bail', id: 'naff', lost: 0, heat: 0, tier: tierFor(0) });
    expect(hands.takeOver).toHaveBeenCalledWith('B');
    expect(view()).toMatchObject({ phase: 'pick', picker: 'B' });
  });

  it('ends when the last life goes', () => {
    const { battle, hands, view } = toMix();
    battle.sample(snap(2, { playing: true }, { playing: true }));
    for (let i = 0; i < LIVES; i++) battle.trick({ type: 'bail', id: 'minging', lost: 0, heat: 0, tier: tierFor(0) });
    expect(view()).toMatchObject({ phase: 'over', winner: 'A', reason: 'lives' });
    expect(hands.stopAll).toHaveBeenCalled();
  });

  it('ends on points after the mix cap', () => {
    const { battle, view } = setup('A');
    battle.start({ A: 'Nico', B: 'Dad' });
    let mixer: DeckId = 'B';
    battle.sample(snap(1, { playing: true }));
    const ids = ['easy', 'tricky', 'dare'];
    const many: BattleTrack[] = Array.from({ length: MIX_CAP }, (_, i) => ({ id: `t${i}`, title: `T${i}`, bpm: 120 }));
    TRACKS.push(...many);
    for (let i = 0; i < MIX_CAP; i++) {
      battle.choose(ids[i] ?? `t${i}`);
      battle.go();
      battle.trick({ type: 'open', out: mixer === 'A' ? 'B' : 'A', in: mixer });
      battle.trick(land(mixer === 'A' ? 200 : 100));
      mixer = mixer === 'A' ? 'B' : 'A';
    }
    TRACKS.splice(5);
    expect(view()).toMatchObject({ phase: 'over', reason: 'cap', mixesDone: MIX_CAP, winner: 'A' });
  });

  it('gives each player one Sync, only on their own mix', () => {
    const { battle, view } = setup('A');
    battle.start({ A: 'Nico', B: 'Dad' });
    expect(battle.trySync()).toBe(false);
    battle.sample(snap(1, { playing: true }));
    battle.choose('easy');
    battle.go();
    expect(battle.canSync()).toBe(true);
    expect(battle.trySync()).toBe(true);
    expect(battle.trySync()).toBe(false);
    expect(view().players.B.syncs).toBe(0);
    expect(view().players.A.syncs).toBe(1);
  });

  it('whistles for a ★★★ trick or a combo and blows the horn for a mix On fire', () => {
    const { battle, hands, view } = toMix();
    battle.trick({ type: 'trick', entries: [entry({ stars: 3, points: 300 })], line: [], pending: 300 });
    expect(hands.sound).toHaveBeenCalledWith('whistle');
    expect(view().players.B.best).toMatchObject({ name: 'Raida!', stars: 3 });
    battle.trick({ type: 'open', out: 'A', in: 'B' });
    battle.trick(land(300, 80));
    expect(hands.sound).toHaveBeenCalledWith('horn');
  });

  it('lets Sync work as usual outside a battle', () => {
    const { battle } = setup();
    expect(battle.trySync()).toBe(true);
  });
});

/** A Battle (Paul's club format) with A's own track playing and B at the keyboard, about to pick their own. */
function toClubTurn() {
  const s = setup('A');
  s.battle.start({ A: 'Nico', B: 'Dad' }, 'one', 'battle');
  expect(s.view()).toMatchObject({ format: 'battle', phase: 'pick', picker: 'A', mixer: 'A', first: true });
  expect(s.battle.choose('far')).toBe(true); // nothing playing yet: any tempo will do
  expect(s.hands.load).toHaveBeenCalledWith('A', 'far');
  expect(s.view()).toMatchObject({ phase: 'opening', turn: 'A', first: false });
  s.battle.sample(snap(1, { playing: true, bpm: 120 }));
  expect(s.view()).toMatchObject({ phase: 'handover', turn: 'B', mixer: 'B' });
  return s;
}

describe('createBattle: Battle (club format)', () => {
  it('has the opener pick and play their own track, then hands over', () => toClubTurn());

  it('lets the mixer pick their own track onto their own deck and mix it in', () => {
    const { battle, hands, view } = toClubTurn();
    battle.go();
    expect(view()).toMatchObject({ phase: 'pick', picker: 'B', mixer: 'B' });
    expect(battle.choose('nobpm')).toBe(false);
    expect(battle.choose('tricky')).toBe(true);
    expect(hands.load).toHaveBeenLastCalledWith('B', 'tricky');
    expect(view().phase).toBe('mix');
    battle.trick({ type: 'open', out: 'A', in: 'B' });
    battle.trick({ type: 'trick', entries: [entry({})], line: [], pending: 100 });
    battle.trick(land(400));
    // A yay for the trick, one for the mix; points not multiplied by the Dare.
    expect(view().players.B).toMatchObject({ points: 400, yays: 2, mixes: 1 });
    expect(view()).toMatchObject({ phase: 'handover', turn: 'A', mixer: 'A' });
  });

  it('blows the whistle on every third yay', () => {
    const { battle, hands, view } = toClubTurn();
    battle.go();
    battle.choose('easy');
    battle.trick({ type: 'trick', entries: [entry({})], line: [], pending: 100 });
    battle.trick({ type: 'trick', entries: [entry({})], line: [], pending: 100 });
    expect(hands.sound).not.toHaveBeenCalledWith('whistle');
    battle.trick({ type: 'trick', entries: [entry({ kind: 'combo' })], line: [], pending: 100 });
    expect(hands.sound).toHaveBeenCalledWith('whistle');
    expect(view().players.B.yays).toBe(4);
    expect(view().crowd).toMatchObject({ deck: 'B', yays: 2, boos: 0 });
  });

  it('boos a Nasty and sends a DJ off the dancefloor at the limit', () => {
    const { battle, hands, view } = toClubTurn();
    battle.go();
    battle.choose('easy');
    battle.sample(snap(2, { playing: true }, { playing: true }));
    battle.trick({ type: 'bail', id: 'rank', lost: 0, heat: 0, tier: tierFor(0) });
    expect(hands.sound).toHaveBeenCalledWith('boo');
    expect(hands.park).toHaveBeenCalledWith('B');
    expect(view()).toMatchObject({ phase: 'mix', nasty: { deck: 'B', boos: NASTY_BOOS }, players: { B: { lives: LIVES } } });
    for (let i = NASTY_BOOS; i < BOO_LIMIT; i += NASTY_BOOS) battle.trick({ type: 'bail', id: 'minging', lost: 0, heat: 0, tier: tierFor(0) });
    expect(view()).toMatchObject({ phase: 'over', winner: 'A', reason: 'boos' });
  });

  it('lets the crowd decide after the mix cap', () => {
    const { battle, view } = toClubTurn();
    const many: BattleTrack[] = Array.from({ length: MIX_CAP }, (_, i) => ({ id: `c${i}`, title: `C${i}`, bpm: 120 }));
    TRACKS.push(...many);
    let mixer: DeckId = 'B';
    for (let i = 0; i < MIX_CAP; i++) {
      battle.go();
      battle.choose(`c${i}`);
      // B lands bigger points, A wins the crowd with more tricks.
      const tricks = mixer === 'A' ? 2 : 0;
      for (let k = 0; k < tricks; k++) battle.trick({ type: 'trick', entries: [entry({})], line: [], pending: 100 });
      battle.trick({ type: 'open', out: mixer === 'A' ? 'B' : 'A', in: mixer });
      battle.trick(land(mixer === 'A' ? 100 : 900));
      mixer = mixer === 'A' ? 'B' : 'A';
    }
    TRACKS.splice(5);
    expect(view()).toMatchObject({ phase: 'over', reason: 'cap', winner: 'A' });
  });
});

describe('sameName', () => {
  it('matches a file name to a crate title', () => {
    const list = pickOptions(TRACKS, 120, '8A', new Set(), ['easy-one.mp3']);
    expect(list.find((o) => o.track.id === 'easy')?.blocked).toBe('played');
  });
});
