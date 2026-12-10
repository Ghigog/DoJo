import type { TutorView } from '../../game/tutorial/tutor';
import { trickIcon } from '../tricks/icons';
import { LESSONS, lessonTitle } from '../../game/tutorial/lessons';
import './tutorial.css';

export interface TutorialOptions {
  onStart: () => void;
  onStop: () => void;
  onSkip: () => void;
  onRestart: () => void;
  /** Starts the lesson again with both tracks back at the top and every control back where it started. */
  onReset: () => void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** "Phrase in 3 bars", then the last four beats counted in. */
export function countdownText(beats: number | null): string {
  if (beats === null) return '';
  if (beats <= 4) return String(beats);
  const bars = Math.ceil(beats / 4);
  return bars === 1 ? 'Phrase in 1 bar' : `Phrase in ${bars} bars`;
}

/**
 * The tutorial's face: a 'Teach me' switch for the header and the coach's speech bubble, which says one
 * instruction at a time, the coach's live read underneath, a count-in to the phrase when it matters, and a
 * star per lesson. Fed by `render(view)`; it never touches the music.
 */
export function createTutorial({ onStart, onStop, onSkip, onRestart, onReset }: TutorialOptions) {
  const button = el('button', 'dojo-tutorial-toggle', 'Teach me');
  button.type = 'button';
  button.title = 'The coach walks you through every trick';
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('mousedown', (e) => e.preventDefault()); // keep Space for Play / pause
  let on = false;
  button.addEventListener('click', () => (on ? onStop() : onStart()));

  const bubble = el('section', 'dojo-tutorial');
  bubble.setAttribute('aria-label', 'Coach');
  bubble.hidden = true;
  const head = el('div', 'dojo-tutorial-head');
  const icon = el('div', 'dojo-tutorial-icon');
  const label = el('div', 'dojo-tutorial-label');
  const count = el('span', 'dojo-tutorial-count');
  const title = el('span', 'dojo-tutorial-title');
  label.append(count, title);
  const skip = el('button', 'dojo-tutorial-action', 'Skip');
  skip.type = 'button';
  skip.title = 'Skip this lesson';
  skip.addEventListener('mousedown', (e) => e.preventDefault());
  skip.addEventListener('click', () => onSkip());
  const reset = el('button', 'dojo-tutorial-action', 'Reset');
  reset.type = 'button';
  reset.title = 'Start this lesson again: both tracks back to the top, every knob and fader back to its start';
  reset.addEventListener('mousedown', (e) => e.preventDefault());
  reset.addEventListener('click', () => onReset());
  const close = el('button', 'dojo-tutorial-action is-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Stop the lessons');
  close.title = 'Stop the lessons (progress is kept)';
  close.addEventListener('mousedown', (e) => e.preventDefault());
  close.addEventListener('click', () => onStop());
  head.append(icon, label, reset, skip, close);

  const text = el('p', 'dojo-tutorial-text');
  text.setAttribute('aria-live', 'polite');
  const hint = el('p', 'dojo-tutorial-hint');
  const countdown = el('div', 'dojo-tutorial-countdown');
  countdown.setAttribute('aria-hidden', 'true');
  const foot = el('div', 'dojo-tutorial-foot');
  const stars = el('ol', 'dojo-tutorial-stars');
  stars.setAttribute('aria-label', 'Lessons');
  const again = el('button', 'dojo-tutorial-action', 'Start over');
  again.type = 'button';
  again.addEventListener('mousedown', (e) => e.preventDefault());
  again.addEventListener('click', () => onRestart());
  foot.append(stars, again);
  bubble.append(head, text, countdown, hint, foot);

  let lastIcon = '';

  function render(v: TutorView) {
    on = v.on;
    button.setAttribute('aria-pressed', String(v.on));
    bubble.hidden = !v.on;
    if (!v.on) return;
    bubble.dataset.tone = v.tone;
    const lesson = LESSONS.find((l) => l.trick === v.trick);
    const iconKey = v.trick ? `${v.trick}:${lesson?.band ?? ''}` : '';
    if (iconKey !== lastIcon) {
      icon.innerHTML = v.trick ? trickIcon(v.trick, lesson?.band).join('') : '';
      lastIcon = iconKey;
    }
    const done = v.tone === 'done';
    count.textContent = done ? 'Lessons' : `Lesson ${v.lesson + 1}/${v.total}`;
    title.textContent = done ? 'All done' : v.title;
    skip.hidden = done;
    again.hidden = !done && !v.stars.every((s) => s !== null);
    text.textContent = v.text;
    hint.textContent = v.hint ?? '';
    hint.hidden = !v.hint;
    const cd = countdownText(v.countdown);
    countdown.textContent = cd;
    countdown.hidden = !cd;
    countdown.dataset.final = String(v.countdown !== null && v.countdown <= 4);
    stars.replaceChildren(
      ...v.stars.map((s, i) => {
        const li = el('li', 'dojo-tutorial-star');
        li.dataset.stars = s === null ? 'none' : String(s);
        if (i === v.lesson && !done) li.dataset.current = 'true';
        li.title = `${LESSONS[i] ? lessonTitle(LESSONS[i]) : ''}: ${s === null ? 'not yet' : `${s} of 3 stars`}`;
        return li;
      }),
    );
  }

  return { button, bubble, render };
}

export type Tutorial = ReturnType<typeof createTutorial>;
