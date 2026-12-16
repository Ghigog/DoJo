import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import '../controls';
import { createBattleCards, createBattleScore, createBattleTurn, createCrowd } from './battle';
import { DARES, pickOptions, type BattleView } from '../../game/battle/battle';

const demo = document.getElementById('demo')!;
const player = (deck: 'A' | 'B', name: string, points: number, lives: number) =>
  ({ deck, name, lives, syncs: 1, points, mixes: 2, best: { name: 'Blenda!', stars: 3 as const, points: 450 } });
const base: BattleView = {
  phase: 'mix', players: { A: player('A', 'Nico', 2450, 3), B: player('B', 'Dad', 1800, 2) }, syncRule: 'one',
  turn: 'B', picker: 'A', mixer: 'B', pickLeft: 22, pick: { title: 'Night Bus', dare: DARES[1] }, timeLeft: 102,
  mixesDone: 4, nasty: null, winner: null, reason: null,
};
const score = createBattleScore();
score.render(base);
const turn = createBattleTurn({ title: (d) => (d === 'A' ? 'Harbour Lights' : 'Night Bus') });
turn.render(base);
const nastyTurn = createBattleTurn({ title: (d) => (d === 'A' ? 'Harbour Lights' : 'Night Bus') });
nastyTurn.render({ ...base, nasty: { deck: 'B', id: 'rank', lives: 2 } });
const crowd = createCrowd(() => new AudioContext());
const sounds = document.createElement('p');
for (const kind of ['whistle', 'horn'] as const) {
  const b = document.createElement('button');
  b.textContent = kind;
  b.addEventListener('click', () => crowd.play(kind));
  sounds.append(b, ' ');
}
demo.append(score.el, turn.el, nastyTurn.el, sounds);

const tracks = [
  { id: '1', title: 'Paper Moon', bpm: 122, key: '8A' },
  { id: '2', title: 'Rebar', bpm: 128, key: '3B' },
  { id: '3', title: 'Moss Line', bpm: 118, key: '9A' },
  { id: '4', title: 'Saltwater', bpm: 124, key: '10A' },
];
const views: Record<string, BattleView> = {
  setup: { ...base, phase: 'setup' },
  pick: { ...base, phase: 'pick', turn: 'A' },
  handover: { ...base, phase: 'handover' },
  over: { ...base, phase: 'over', winner: 'A', reason: 'lives', nasty: { deck: 'B', id: 'rank', lives: 0 } },
};
const which = new URLSearchParams(location.search).get('card') ?? 'pick';
const cards = createBattleCards({ onStart: () => {}, onChoose: () => {}, onGo: () => {}, onRematch: () => {}, onSwap: () => {}, onDone: () => cards.hide() });
demo.append(cards.el);
cards.render(views[which] ?? views.pick, () => pickOptions(tracks, 120, '8A', new Set(['4'])));
