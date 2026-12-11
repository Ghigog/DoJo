import '../../styles/fonts';
import '../../styles/tokens.css';
import '../../styles/global.css';
import type { TutorView } from '../../game/tutorial/tutor';
import { createTutorial } from './tutorial';

// One bubble per moment of a lesson, each hanging beside a stand-in for the coach.
const root = document.getElementById('demo')!;
root.style.cssText = 'display:grid;gap:var(--space-6);padding:var(--space-5);justify-items:start';

const base: TutorView = {
  on: true, lesson: 4, total: 19, title: 'Swop! (Lows)', trick: 'swop', combo: null, group: 'eq', text: '', hint: null, tone: 'say',
  countdown: null, pulse: null, stepId: null, out: null, step: 1, steps: 8, card: null, stars: [3, 2, null, null, null, null, null, null, null, null, null], skipped: [false, false, false, true, false, false, false, false, false, false, false],
};
const views: Partial<TutorView>[] = [
  { lesson: 0, title: 'Raida!', trick: 'raida', stars: Array(11).fill(null), step: 0,
    text: 'Lesson 1 of 11: Raida!, fader ride. The fader ride: fade one track into the next, slow and smooth.',
    hint: 'Load a track on deck B.' },
  { text: 'Now line the beats up. Hold , or . to nudge deck B until I say locked.', hint: 'Deck B is a touch ahead: hold , to slow it.' },
  { text: 'Locked in. Have a listen.', tone: 'praise' },
  { text: "On the next phrase, swap the basses: deck A's Low down and deck B's Low up, at the same moment.", countdown: 11, pulse: 1 },
  { text: "On the next phrase, swap the basses: deck A's Low down and deck B's Low up, at the same moment.", countdown: 3, pulse: 1 },
  { text: 'Rank! Two bass lines at once. Swop them. Let\'s set it up again.', tone: 'fix' },
  { text: '★★★ Swop! (Lows) landed. First try. With Peng!', tone: 'result', stars: [3, 2, 3, null, null, null, null, null, null, null, null] },
  // Replaying with every lesson passed: Reset and Start over share the foot with the squares, and wrap.
  { lesson: 10, title: 'Dabbul Drop!', trick: 'dabbul', stars: [3, 2, 3, 3, 2, 3, 3, 2, 3, 2, 3],
    text: "Two basses now. Turn deck A's Low all the way down (Alt+N on deck A) so deck B's bass carries on alone.",
    hint: 'Deck B is a touch behind: hold . to push it.' },
  { text: "That's every trick. 29 of 33 stars. The decks are all yours.", tone: 'done', trick: null, stars: [3, 2, 3, 3, 2, 3, 3, 2, 3, 2, 3] },
];
for (const v of views) {
  const slot = document.createElement('div');
  slot.style.cssText = 'position:relative;width:80px;height:96px;margin-bottom:120px;background:var(--color-ink-faint)';
  const t = createTutorial({ onPick() {}, getProgress: () => [], onStop() {}, onSkip() {}, onRestart() {}, onDismiss() {}, onReset() {}, onGoTo() {} });
  t.render({ ...base, ...v });
  slot.append(t.bubble);
  root.append(slot);
}

// The coach's card, over everything: OK steps through a fail, an intro, praise and a result.
const cards: TutorView['card'][] = [
  { kind: 'fail', nasty: 'rank', title: 'Rank!', term: 'Mud', text: 'Two bass lines at once. Swop them.' },
  { kind: 'intro', title: 'Swop! (Lows)', term: 'Lesson 3 of 11', text: 'The bass swap. Hand the bass line from one track to the other in one move.' },
  { kind: 'praise', title: 'Nice!', term: 'Swop! (Lows)', text: 'Locked in. Have a listen.' },
  { kind: 'result', title: '★★☆', term: 'Swop! (Lows) landed', text: 'First try.' },
];
let shown = 0;
const showCard = () => failing.render({ ...base, card: cards[shown % cards.length] });
const failing = createTutorial({ onPick() {}, getProgress: () => [], onStop() {}, onSkip() {}, onRestart() {}, onReset() {}, onDismiss: () => { shown += 1; showCard(); } });
showCard();
document.body.append(failing.card);
