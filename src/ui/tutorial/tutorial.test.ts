import { describe, expect, it, vi } from 'vitest';
import type { TutorView } from '../../game/tutorial/tutor';
import { createTutorial } from './tutorial';

const view = (v: Partial<TutorView> = {}): TutorView => ({
  on: true, lesson: 0, total: 2, title: 'Swop! (Lows)', trick: 'swop', text: '', hint: null, tone: 'say',
  countdown: null, pulse: null, stepId: null, out: null, step: 1, steps: 4, stars: [null, null], card: null, ...v,
});

const setup = () => {
  const onDismiss = vi.fn();
  const t = createTutorial({ onStart() {}, onStop() {}, onSkip() {}, onRestart() {}, onReset() {}, onDismiss });
  document.body.append(t.bubble, t.card);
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

  it('shows the nasty, what went wrong and an OK that has focus', () => {
    const { t, onDismiss } = setup();
    t.render(view({ tone: 'fix', card: { kind: 'fail', nasty: 'rank', title: 'Rank!', term: 'Mud', text: 'Two bass lines at once. Swop them.' } }));
    expect(t.card.hidden).toBe(false);
    expect(t.card.querySelector('[role="alertdialog"]')?.getAttribute('aria-modal')).toBe('true');
    expect(t.card.querySelector('img[data-icon="rank"]')).not.toBeNull();
    expect(t.card.textContent).toContain('Rank!');
    expect(t.card.textContent).toContain('Two bass lines at once.');
    const ok = t.card.querySelector('button')!;
    expect(document.activeElement).toBe(ok);
    ok.click();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('dismisses on Enter or Escape and hides once the coach moves on', () => {
    const { t, onDismiss } = setup();
    t.render(view({ card: { kind: 'fail', nasty: 'naff', title: 'Naff!', term: 'Pulled out', text: 'Went quiet.' } }));
    t.card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    t.render(view());
    expect(t.card.hidden).toBe(true);
  });

  it('shows the lesson\'s own sticker on an intro, without the restart note', () => {
    const { t } = setup();
    t.render(view({ card: { kind: 'intro', title: 'Swop! (Lows)', term: 'Lesson 1 of 2', text: 'The bass swap.' } }));
    expect(t.card.querySelector('img[data-icon="swop-low"]')).not.toBeNull();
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
    const t = createTutorial({ onStart() {}, onStop() {}, onSkip() {}, onRestart() {}, onReset() {}, onDismiss() {}, onGoTo });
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
