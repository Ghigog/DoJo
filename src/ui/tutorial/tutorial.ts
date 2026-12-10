import type { TutorView } from '../../game/tutorial/tutor';
import { trickIcon } from '../tricks/icons';
import { LESSONS, lessonTitle } from '../../game/tutorial/lessons';
import './tutorial.css';

export interface TutorialOptions {
  onStart: () => void;
  onStop: () => void;
  onSkip: () => void;
  onRestart: () => void;
  /** OK on the coach's card (intro, praise, result or a failed try). */
  onDismiss: () => void;
  /** Starts the lesson again with both tracks back at the top and every control back where it started. */
  onReset: () => void;
  /** A lesson square was clicked: jump to that lesson. */
  onGoTo?: (lesson: number) => void;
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
export function createTutorial({ onStart, onStop, onSkip, onRestart, onDismiss, onReset, onGoTo }: TutorialOptions) {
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
  head.append(icon, label, skip, close);

  const text = el('p', 'dojo-tutorial-text');
  text.setAttribute('aria-live', 'polite');
  const hint = el('p', 'dojo-tutorial-hint');
  const countdown = el('div', 'dojo-tutorial-countdown');
  countdown.setAttribute('aria-hidden', 'true');
  // Four squares, one per beat of the bar, lit on the beat as it's heard: when to snap on a timed step.
  const beats = el('div', 'dojo-tutorial-beats');
  beats.setAttribute('aria-hidden', 'true');
  const beatSquares = [0, 1, 2, 3].map(() => beats.appendChild(el('span', 'dojo-tutorial-beat')));
  const timing = el('div', 'dojo-tutorial-timing');
  timing.append(countdown, beats);
  const foot = el('div', 'dojo-tutorial-foot');
  const stars = el('ol', 'dojo-tutorial-stars');
  stars.setAttribute('aria-label', 'Lessons');
  const again = el('button', 'dojo-tutorial-action', 'Start over');
  again.type = 'button';
  again.addEventListener('mousedown', (e) => e.preventDefault());
  again.addEventListener('click', () => onRestart());
  const footActions = el('div', 'dojo-tutorial-foot-actions');
  footActions.append(reset, again);
  foot.append(stars, footActions);
  bubble.append(head, text, timing, hint, foot);

  // Anything the coach needs read: a modal card with a sticker (the nasty on a fail, else the lesson's trick),
  // the message and an OK. Nothing moves on until it's pressed.
  const cardEl = el('div', 'dojo-tutorial-modal');
  cardEl.hidden = true;
  const cardBox = el('section', 'dojo-tutorial-card-box');
  cardBox.setAttribute('role', 'alertdialog');
  cardBox.setAttribute('aria-modal', 'true');
  cardBox.setAttribute('aria-labelledby', 'dojo-tutorial-card-title');
  cardBox.setAttribute('aria-describedby', 'dojo-tutorial-card-text');
  const cardIcon = el('div', 'dojo-tutorial-card-icon');
  const cardTitle = el('h2', 'dojo-tutorial-card-title');
  cardTitle.id = 'dojo-tutorial-card-title';
  const cardTerm = el('div', 'dojo-tutorial-card-term');
  const cardText = el('p', 'dojo-tutorial-card-text');
  cardText.id = 'dojo-tutorial-card-text';
  const cardNote = el('p', 'dojo-tutorial-card-note', 'Both tracks start again from the top.');
  const ok = el('button', 'dojo-tutorial-card-ok', 'OK');
  ok.type = 'button';
  ok.addEventListener('click', () => onDismiss());
  cardEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onDismiss();
    }
  });
  cardBox.append(cardIcon, cardTitle, cardTerm, cardText, cardNote, ok);
  cardEl.append(cardBox);
  let cardKey = '';
  let returnTo: HTMLElement | null = null;

  function renderCard(f: TutorView['card'], trick: TutorView['trick']) {
    const key = f ? JSON.stringify([f, trick]) : '';
    if (key === cardKey) return;
    const wasOpen = cardKey !== '';
    cardKey = key;
    cardEl.hidden = !f;
    if (!f) {
      if (wasOpen && cardEl.contains(document.activeElement)) returnTo?.focus();
      returnTo = null;
      return;
    }
    const own = f.trick ?? trick;
    const band = LESSONS.find((l) => l.trick === own)?.band;
    const sticker = f.kind === 'fail' ? f.nasty ?? 'naff' : own;
    cardIcon.innerHTML = sticker ? trickIcon(sticker, band).join('') : '';
    cardBox.dataset.kind = f.kind;
    cardNote.hidden = f.kind !== 'fail';
    cardText.hidden = !f.text;
    cardTitle.textContent = f.title;
    cardTerm.textContent = f.term;
    cardText.textContent = f.text;
    if (!wasOpen) returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ok.focus({ preventScroll: true });
  }

  let lastIcon = '';

  function render(v: TutorView) {
    on = v.on;
    button.setAttribute('aria-pressed', String(v.on));
    bubble.hidden = !v.on;
    renderCard(v.on ? v.card : null, v.trick);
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
    reset.hidden = done;
    again.hidden = !done && !v.stars.every((s) => s !== null);
    text.textContent = v.text;
    hint.textContent = v.hint ?? '';
    hint.hidden = !v.hint;
    const cd = countdownText(v.countdown);
    countdown.textContent = cd;
    countdown.hidden = !cd;
    countdown.dataset.final = String(v.countdown !== null && v.countdown <= 4);
    const pulse = v.pulse ?? null;
    beats.hidden = pulse === null;
    beatSquares.forEach((b, i) => b.toggleAttribute('data-on', i === pulse));
    timing.hidden = countdown.hidden && beats.hidden;
    stars.replaceChildren(
      ...v.stars.map((s, i) => {
        const li = el('li', 'dojo-tutorial-star');
        const skipped = s === null && !!v.skipped?.[i];
        li.dataset.stars = s === null ? 'none' : String(s);
        if (skipped) li.dataset.skipped = 'true';
        const current = i === v.lesson && !done;
        if (current) li.dataset.current = 'true';
        const name = LESSONS[i] ? lessonTitle(LESSONS[i]) : `Lesson ${i + 1}`;
        const state = skipped ? 'skipped' : s === null ? 'not yet' : `${s} of 3 stars`;
        const go = el('button', 'dojo-tutorial-star-go');
        go.type = 'button';
        go.title = current ? `${name}: ${state}` : `${name}: ${state}. Click to go to this lesson`;
        go.setAttribute('aria-label', go.title);
        if (current) go.setAttribute('aria-current', 'step');
        go.disabled = current || !onGoTo;
        go.addEventListener('mousedown', (e) => e.preventDefault());
        go.addEventListener('click', () => onGoTo?.(i));
        li.append(go);
        return li;
      }),
    );
  }

  return { button, bubble, card: cardEl, render };
}

export type Tutorial = ReturnType<typeof createTutorial>;
