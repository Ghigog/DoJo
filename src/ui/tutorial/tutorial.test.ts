import { describe, expect, it, vi } from 'vitest';
import type { TutorView } from '../../game/tutorial/tutor';
import { createTutorial, planWindow } from './tutorial';

const view = (v: Partial<TutorView> = {}): TutorView => ({
  on: true, lesson: 0, total: 2, title: 'Swop! (Lows)', trick: 'swop', combo: null, group: null, text: '', hint: null, tone: 'say',
  countdown: null, pulse: null, stepId: null, out: null, step: 1, steps: 4, stars: [null, null], card: null, ...v,
});

const setup = () => {
  const onDismiss = vi.fn();
  const t = createTutorial({ onPick() {}, getProgress: () => [], onStop() {}, onSkip() {}, onRestart() {}, onReset() {}, onDismiss });
  document.body.append(t.bubble);
  return { t, onDismiss };
};

describe('tutorial card', () => {
  it('lights the beat square for the beat of the bar on a timed step, and hides them otherwise', () => {
    const { t } = setup();
    t.render(view({ countdown: 6, pulse: 2 }));
    const squares = [...t.bubble.querySelectorAll('.dojo-tutorial-beat')];
    expect(squares.map((b) => b.hasAttribute('data-on'))).toEqual([false, false, true, false]);
    expect(t.bubble.querySelector<HTMLElement>('.dojo-tutorial-beats')!.hidden).toBe(false);
    t.render(view());
    expect(t.bubble.querySelector<HTMLElement>('.dojo-tutorial-timing')!.hidden).toBe(true);
  });

  it('is hidden until a try fails', () => {
    const { t } = setup();
    t.render(view());
    expect(t.card.hidden).toBe(true);
  });

  it('shows the nasty, what went wrong and an OK inside the coach bubble, without taking focus', () => {
    const { t, onDismiss } = setup();
    t.render(view({ tone: 'fix', card: { kind: 'fail', nasty: 'rank', title: 'Rank!', term: 'Mud', text: 'Two bass lines at once. Swop them.' } }));
    expect(t.card.hidden).toBe(false);
    expect(t.bubble.contains(t.card)).toBe(true);
    expect(t.bubble.hasAttribute('data-card')).toBe(true);
    expect(t.card.querySelector('img[data-icon="rank"]')).not.toBeNull();
    expect(t.card.textContent).toContain('Rank!');
    expect(t.card.textContent).toContain('Two bass lines at once.');
    const ok = t.card.querySelector('button')!;
    expect(document.activeElement).not.toBe(ok);
    ok.click();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('dismisses on Enter and hides once the coach moves on', () => {
    const { t, onDismiss } = setup();
    t.render(view({ card: { kind: 'fail', nasty: 'naff', title: 'Naff!', term: 'Pulled out', text: 'Went quiet.' } }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    t.render(view());
    expect(t.card.hidden).toBe(true);
  });

  it('shows an intro as just its line under the bubble head, without the restart note', () => {
    const { t } = setup();
    t.render(view({ card: { kind: 'intro', title: 'Swop! (Lows)', term: 'Lesson 1 of 2', text: 'The bass swap.' } }));
    // One title only: the bubble's head names the lesson, the card just says its line.
    expect(t.card.querySelector('img')).toBeNull();
    expect((t.card.querySelector('.dojo-tutorial-card-title') as HTMLElement).hidden).toBe(true);
    expect((t.card.querySelector('.dojo-tutorial-card-term') as HTMLElement).hidden).toBe(true);
    expect(t.card.textContent).toContain('The bass swap.');
    expect((t.card.querySelector('.dojo-tutorial-card-note') as HTMLElement).hidden).toBe(true);
  });

  it('shows the landed trick on a result, not the next lesson\'s', () => {
    const { t } = setup();
    t.render(view({ trick: 'marsta', card: { kind: 'result', trick: 'wosha', title: '★★☆', term: 'Wosha! (Highs) landed', text: 'First try.' } }));
    expect(t.card.querySelector('img[data-icon="wosha"]')).not.toBeNull();
    expect(t.card.querySelector('img[data-icon="marsta"]')).toBeNull();
  });

  it('hides when the lessons stop', () => {
    const { t } = setup();
    t.render(view({ card: { kind: 'fail', nasty: 'naff', title: 'Naff!', term: 'Pulled out', text: 'Went quiet.' } }));
    t.render(view({ on: false, card: { kind: 'fail', nasty: 'naff', title: 'Naff!', term: 'Pulled out', text: 'Went quiet.' } }));
    expect(t.card.hidden).toBe(true);
  });
});

describe('lesson squares', () => {
  it('jump to their lesson and mark skipped ones', () => {
    const onGoTo = vi.fn();
    const t = createTutorial({ onPick() {}, getProgress: () => [], onStop() {}, onSkip() {}, onRestart() {}, onReset() {}, onDismiss() {}, onGoTo });
    t.render(view({ lesson: 1, stars: [null, null], skipped: [true, false] }));
    const squares = t.bubble.querySelectorAll<HTMLElement>('.dojo-tutorial-star');
    expect(squares[0].dataset.skipped).toBe('true');
    expect(squares[1].dataset.skipped).toBeUndefined();
    const [first, current] = [...t.bubble.querySelectorAll<HTMLButtonElement>('.dojo-tutorial-star-go')];
    expect(current.disabled).toBe(true);
    first.click();
    expect(onGoTo).toHaveBeenCalledWith(0);
  });
});

describe('lesson picker', () => {
  it('opens from Teach me with a card per group, best stars per trick, and starts the one picked', () => {
    const onPick = vi.fn();
    const t = createTutorial({
      onPick,
      getProgress: () => [
        { title: 'Raida!', group: 'fade', trick: 'raida', stars: 2 },
        { title: 'Blenda!', group: 'fade', trick: 'blenda', stars: null },
        { title: 'Swop! (Lows)', group: 'eq', trick: 'swop', stars: 3 },
        { title: 'Dabbul Drop!', group: 'special', trick: 'dabbul', stars: null },
        { title: 'Marsta!', group: 'deck', trick: 'marsta', stars: null },
      ],
      onStop() {}, onSkip() {}, onRestart() {}, onReset() {}, onDismiss() {},
    });
    document.body.append(t.button, t.picker);
    expect(t.isPickerOpen()).toBe(false);
    t.button.click();
    expect(t.isPickerOpen()).toBe(true);
    const cards = [...t.picker.querySelectorAll<HTMLElement>('.dojo-lesson-card')];
    expect(cards.map((c) => c.dataset.group)).toEqual(['fade', 'eq', 'deck', 'special']); // no lessons, no card: Basics isn't in this list
    expect(cards[0].style.getPropertyValue('--stripe')).toBe('var(--color-group-fade)');
    expect(cards[0].querySelector('.dojo-lesson-card-score')!.textContent).toBe('2 / 6 ★');
    expect([...cards[0].querySelectorAll('.dojo-lesson-card-stars')].map((s) => s.textContent)).toEqual(['★★☆', '☆☆☆']);
    expect(cards[0].querySelectorAll('.dojo-lesson-card-stars .is-on')).toHaveLength(2);
    expect(cards[1].querySelector('.dojo-lesson-card-start')!.textContent).toBe('Go again');
    expect(cards[3].querySelector('.dojo-sparkles')).not.toBeNull();
    // A trick on a card starts there; the card's own button starts the group.
    cards[0].querySelectorAll<HTMLButtonElement>('.dojo-lesson-card-go')[1].click();
    expect(onPick).toHaveBeenLastCalledWith('fade', 1);
    expect(t.isPickerOpen()).toBe(false);
    t.button.click();
    t.picker.querySelectorAll<HTMLButtonElement>('.dojo-lesson-card-start')[1].click();
    expect(onPick).toHaveBeenLastCalledWith('eq', undefined);
    t.button.click();
    t.picker.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(t.isPickerOpen()).toBe(false);
  });

  it('shows the trick under way as a bar in the bubble, only the lesson\'s own, with no helper line (the coach says what to do)', () => {
    const { t } = setup();
    t.render(view({ trick: 'raida', hint: 'Keep fading.' }));
    t.setProgress([
      { key: 'marsta', id: 'marsta', value: 0, max: 4, unit: 'beats', marks: [], hint: 'Locked.' },
      { key: 'raida', id: 'raida', value: 8, max: 16, unit: 'beats', marks: [{ at: 16, stars: 1 }], hint: 'Keep fading.' },
    ]);
    const rows = t.bubble.querySelectorAll('.dojo-tutorial-progress .dojo-progress');
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelector('[role="progressbar"]')?.getAttribute('aria-valuetext')).toBe('2 / 4 bars');
    expect(rows[0].querySelector('.dojo-progress-hint')).toBeNull();
    t.setProgress([]);
    expect(t.bubble.querySelector('.dojo-tutorial-progress')!.children).toHaveLength(0);
  });
});

describe('lesson strip', () => {
  it('splits the bubble over the strip: what to do beside the coach, progress and the plan on the other card', () => {
    const { t } = setup();
    document.body.append(t.side);
    t.setPlace('deck');
    t.render(view({
      text: 'Kill deck B\'s Low.', hint: 'Turn it all the way down.',
      plan: [{ text: 'Play deck B.', state: 'done' }, { text: 'Kill deck B\'s Low.', state: 'now' }, { text: 'Bring deck B in.', state: 'next' }],
    }));
    expect(t.bubble.dataset.place).toBe('deck');
    expect(t.bubble.textContent).toContain('Kill deck B\'s Low.');
    // The live read, the lesson squares and the buttons are on the side card, not in the bubble.
    expect(t.bubble.querySelector('.dojo-tutorial-hint')).toBeNull();
    expect(t.side.hidden).toBe(false);
    expect(t.side.querySelector('.dojo-tutorial-hint')!.textContent).toBe('Turn it all the way down.');
    expect(t.side.querySelector('.dojo-tutorial-stars')).not.toBeNull();
    expect([...t.side.querySelectorAll('.dojo-tutorial-action')].map((b) => b.textContent)).toEqual(expect.arrayContaining(['Skip', 'Reset', '×']));
    const steps = [...t.side.querySelectorAll<HTMLElement>('.dojo-lesson-plan-step')];
    expect(steps.map((s) => s.dataset.state)).toEqual(['done', 'now', 'next']);
    expect(steps[1].getAttribute('aria-current')).toBe('step');
    // Back in the header, the bubble holds it all again and the side card goes.
    t.setPlace('header');
    expect(t.bubble.querySelector('.dojo-tutorial-hint')).not.toBeNull();
    expect(t.side.hidden).toBe(true);
  });

  it('shows the plan from the step before the open one', () => {
    const plan = ['a', 'b', 'c', 'd', 'e'].map((text, i) => ({ text, state: (i < 2 ? 'done' : i === 2 ? 'now' : 'next') as 'done' | 'now' | 'next' }));
    expect(planWindow(plan).map((p) => p.text)).toEqual(['b', 'c', 'd']);
    expect(planWindow(plan.map((p) => ({ ...p, state: 'next' as const }))).map((p) => p.text)).toEqual(['a', 'b', 'c']);
    // At the end: the last few, not an empty window.
    expect(planWindow(plan.map((p) => ({ ...p, state: 'done' as const }))).map((p) => p.text)).toEqual(['c', 'd', 'e']);
  });
});
