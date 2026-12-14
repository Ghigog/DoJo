import type { PlanItem, TutorView } from '../../game/tutorial/tutor';
import { trickIcon } from '../tricks/icons';
import { createButton } from '../controls';
import { progressRow, setStripe, sparkles } from '../tricks/tricks';
import type { Progress } from '../../game/tricks/engine';
import { lessonGroup, lessonTitle, TUTORIAL } from '../../game/tutorial/lessons';
import { comboParts, GROUP_LABEL, GROUPS, type Group, type Stars } from '../../game/tricks/catalog';
import './tutorial.css';

/** What the picker shows for one lesson. */
export interface LessonInfo {
  title: string;
  group: Group;
  trick: string;
  stars: number | null;
}

/** One line under each group's name in the picker: what it teaches. */
export const GROUP_BLURB: Record<Group, string> = {
  basics: 'Hands on every control: click, scroll and keys.',
  fade: 'Hand over with the faders and the crossfader.',
  eq: 'Swap, wash and chop with the EQ knobs.',
  deck: 'Hands on the decks: tempo, rewind, scratch.',
  special: 'The double drop, then every combo, part by part.',
};

export interface TutorialOptions {
  /** A lesson was picked: a group, from lesson `at` (its index in the tutorial) or its first short of ★★★. */
  onPick: (group: Group, at?: number) => void;
  /** Best stars per lesson, read each time the picker opens. */
  getProgress: () => readonly LessonInfo[];
  onStop: () => void;
  onSkip: () => void;
  onRestart: () => void;
  /** OK on the coach's card in the bubble (intro, result or a failed try). */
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

/** How many of the plan's steps show at once: the last one done, the open one and what comes next. */
export const PLAN_SHOWN = 3;

/** The stretch of the plan to show: from the step before the open one, `PLAN_SHOWN` long. */
export function planWindow(plan: readonly PlanItem[], shown = PLAN_SHOWN): PlanItem[] {
  const now = plan.findIndex((p) => p.state !== 'done');
  const at = now === -1 ? plan.length : now;
  const start = Math.max(0, Math.min(at - 1, plan.length - shown));
  return plan.slice(start, start + shown);
}

/** Where the bubble sits: in the header beside the coach, or in the decks' lesson strip (FX hidden while it runs). */
export type BubblePlace = 'header' | 'deck';

/** Text-size steps the bubble takes down, one by one, until its words fit the strip (data-fit). */
export const FIT_STEPS = 3;

/**
 * The tutorial's face: a 'Teach me' switch for the header and the coach's speech bubble, which says one
 * instruction at a time, the coach's live read underneath, a count-in to the phrase when it matters, and a
 * star per lesson. Fed by `render(view)`; it never touches the music.
 */
export function createTutorial({ onPick, getProgress, onStop, onSkip, onRestart, onDismiss, onReset, onGoTo }: TutorialOptions) {
  const button = el('button', 'dojo-tutorial-toggle', 'Teach me');
  button.type = 'button';
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('mousedown', (e) => e.preventDefault()); // keep Space for Play / pause
  let on = false;
  button.addEventListener('click', () => (on ? onStop() : openPicker()));

  // The lesson picker: four cards, one per group in its colour, each with its tricks and your best stars.
  const picker = el('div', 'dojo-lesson-picker');
  picker.hidden = true;
  const pickerBox = el('section', 'panel dojo-lesson-picker-box');
  pickerBox.setAttribute('role', 'dialog');
  pickerBox.setAttribute('aria-modal', 'true');
  pickerBox.setAttribute('aria-labelledby', 'dojo-lesson-picker-title');
  const pickerBar = el('header', 'panel-bar dojo-lesson-picker-bar');
  const pickerTitle = el('h2', 'dojo-lesson-picker-title', 'Teach me');
  pickerTitle.id = 'dojo-lesson-picker-title';
  const pickerClose = createButton({ label: 'Close', tool: 'crossfader', onPress: () => closePicker() });
  pickerBar.append(pickerTitle, pickerClose.el);
  const cards = el('div', 'dojo-lesson-picker-cards');
  pickerBox.append(pickerBar, cards);
  picker.append(pickerBox);
  picker.addEventListener('keydown', (e) => {
    e.stopPropagation(); // the app's shortcuts don't fire while it's open
    if (e.key === 'Escape') {
      e.preventDefault();
      closePicker();
    }
  });
  picker.addEventListener('pointerdown', (e) => {
    if (e.target === picker) closePicker();
  });
  let pickerReturn: HTMLElement | null = null;

  function pick(group: Group, at?: number) {
    closePicker();
    onPick(group, at);
  }

  function openPicker() {
    const lessons = getProgress();
    // A card per group with lessons: Basics, Fade, EQ, Deck, Combos & specials.
    cards.replaceChildren(...GROUPS.filter((g) => lessons.some((l) => l.group === g)).map((g) => {
      const card = el('section', 'dojo-lesson-card');
      card.dataset.group = g;
      setStripe(card, g);
      const mine = lessons.map((l, i) => [l, i] as const).filter(([l]) => l.group === g);
      const got = mine.reduce((n, [l]) => n + (l.stars ?? 0), 0);
      const head = el('header', 'dojo-lesson-card-head');
      head.append(el('h3', 'dojo-lesson-card-title', GROUP_LABEL[g]), el('span', 'dojo-lesson-card-score', `${got} / ${mine.length * 3} ★`));
      if (g === 'special') head.append(sparkles());
      const list = el('ol', 'dojo-lesson-card-list');
      for (const [l, i] of mine) {
        const item = el('li', 'dojo-lesson-card-item');
        const go = el('button', 'dojo-lesson-card-go');
        go.type = 'button';
        const n = l.stars ? Math.max(1, Math.min(3, l.stars)) as Stars : 0;
        go.setAttribute('aria-label', `${l.title}: ${l.stars ? `${l.stars} of 3 stars` : 'not done yet'}. Start here`);
        const stars = el('span', 'dojo-lesson-card-stars');
        stars.setAttribute('aria-hidden', 'true');
        for (let k = 1; k <= 3; k++) stars.append(el('span', k <= n ? 'is-on' : 'is-off', k <= n ? '★' : '☆'));
        go.append(el('span', 'dojo-lesson-card-name', l.title), stars);
        go.dataset.done = String(Boolean(l.stars));
        go.addEventListener('click', () => pick(g, i));
        item.append(go);
        list.append(item);
      }
      const start = el('button', 'dojo-lesson-card-start', got >= mine.length * 3 ? 'Go again' : got ? 'Carry on' : 'Start');
      start.type = 'button';
      start.addEventListener('click', () => pick(g));
      card.append(head, el('p', 'dojo-lesson-card-blurb', GROUP_BLURB[g]), list, start);
      return card;
    }));
    picker.hidden = false;
    pickerReturn = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cards.querySelector<HTMLButtonElement>('.dojo-lesson-card-start')?.focus({ preventScroll: true });
  }

  function closePicker() {
    if (picker.hidden) return;
    picker.hidden = true;
    if (pickerReturn?.isConnected) pickerReturn.focus();
    pickerReturn = null;
  }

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
  skip.addEventListener('mousedown', (e) => e.preventDefault());
  skip.addEventListener('click', () => onSkip());
  const reset = el('button', 'dojo-tutorial-action', 'Reset');
  reset.type = 'button';
  reset.setAttribute('aria-description', 'Start this lesson again from the top');
  reset.addEventListener('mousedown', (e) => e.preventDefault());
  reset.addEventListener('click', () => onReset());
  const close = el('button', 'dojo-tutorial-action is-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Stop the lessons');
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
  // The lesson's trick under way, live: its bar and star marks (the same rows the score popup shows in free play).
  const meters = el('div', 'dojo-tutorial-progress');
  bubble.append(head, text, timing, hint, meters, foot);

  // The lesson strip's second card (on deck B while a lesson runs where the decks show FX): Progress, the lesson's
  // bars and the coach's live read, big; and The plan, the try's steps ticked off, with Skip, Reset and ×.
  const side = el('section', 'dojo-lesson-side');
  side.setAttribute('aria-label', 'Lesson progress');
  side.hidden = true;
  const progressCol = el('div', 'dojo-lesson-side-progress');
  const progressEmpty = el('p', 'dojo-lesson-side-empty', 'Your progress shows here as you go.');
  const planCol = el('div', 'dojo-lesson-side-plan');
  const planHead = el('div', 'dojo-lesson-side-head');
  const planTitle = el('h3', 'dojo-lesson-side-title', 'The plan');
  const planList = el('ol', 'dojo-lesson-plan');
  const sideCols = el('div', 'dojo-lesson-side-cols');
  sideCols.append(progressCol, planCol);
  side.append(sideCols);
  let place: BubblePlace = 'header';

  /** Moves the bubble's parts to suit where it is: all in one bubble in the header, or split over the strip. */
  function setPlace(next: BubblePlace) {
    place = next;
    bubble.dataset.place = next;
    if (next === 'deck') {
      head.replaceChildren(icon, label);
      footActions.replaceChildren(skip, reset, again, close);
      bubble.replaceChildren(head, cardBox, timing, text);
      progressCol.replaceChildren(el('h3', 'dojo-lesson-side-title', 'Progress'), meters, hint, progressEmpty);
      planHead.replaceChildren(planTitle);
      planCol.replaceChildren(planHead, planList);
      // The lesson squares and Skip, Reset, × run along the card's top.
      side.replaceChildren(foot, sideCols);
    } else {
      head.replaceChildren(icon, label, skip, close);
      footActions.replaceChildren(reset, again);
      bubble.replaceChildren(head, cardBox, text, timing, hint, meters, foot);
      side.hidden = true;
    }
    fitKey = '';
    fit();
  }

  /** In a short strip, fewer plan steps: the one done before goes first, then the furthest ahead, never the open one. */
  function trimPlan() {
    if (place !== 'deck' || side.hidden) return;
    while (planList.children.length > 1 && planList.scrollHeight > planList.clientHeight + 1) {
      const first = planList.firstElementChild as HTMLElement;
      (first.dataset.state === 'done' ? first : planList.lastElementChild!).remove();
    }
  }

  let fitKey = '';
  /**
   * In the strip the bubble never grows: its words step down a size at a time (data-fit) until they fit the space
   * it has. Measured only when the words or the bubble's size change.
   */
  function fit() {
    if (place !== 'deck' || bubble.hidden) return;
    const key = `${text.textContent}|${cardKey}|${bubble.clientWidth}x${bubble.clientHeight}`;
    if (key === fitKey) return;
    fitKey = key;
    let f = 0;
    bubble.dataset.fit = '0';
    while (f < FIT_STEPS && bubble.scrollHeight > bubble.clientHeight + 1) bubble.dataset.fit = String(++f);
  }
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => fit()).observe(bubble);

  // Anything the coach needs read while nothing is mixing (a lesson's intro, its result, why a try failed) shows
  // in the bubble itself, in place of the step, with an OK: a sticker (the nasty on a fail, else the trick), the
  // message, and OK (or Enter). It takes no focus, so every deck key keeps working.
  const cardBox = el('div', 'dojo-tutorial-card-box');
  cardBox.hidden = true;
  cardBox.setAttribute('role', 'status');
  const cardIcon = el('div', 'dojo-tutorial-card-icon');
  const cardTitle = el('h3', 'dojo-tutorial-card-title');
  const cardTerm = el('div', 'dojo-tutorial-card-term');
  const cardText = el('p', 'dojo-tutorial-card-text');
  const cardNote = el('p', 'dojo-tutorial-card-note', 'Both tracks start again from the top.');
  const ok = el('button', 'dojo-tutorial-card-ok', 'OK');
  ok.type = 'button';
  ok.addEventListener('mousedown', (e) => e.preventDefault()); // keep Space for Play / pause
  ok.addEventListener('click', () => onDismiss());
  cardBox.append(cardIcon, cardTitle, cardTerm, cardText, cardNote, ok);
  head.after(cardBox);
  let cardKey = '';
  document.addEventListener('keydown', (e) => {
    if (cardBox.hidden || bubble.hidden || e.key !== 'Enter' || e.defaultPrevented) return;
    const t = e.target as HTMLElement | null;
    if (t && t !== ok && t.closest('input, textarea, select, button, [contenteditable]')) return;
    e.preventDefault();
    onDismiss();
  });

  function renderCard(f: TutorView['card'], trick: TutorView['trick'] | TutorView['combo']) {
    const key = f ? JSON.stringify([f, trick]) : '';
    if (key === cardKey) return;
    cardKey = key;
    cardBox.hidden = !f;
    bubble.toggleAttribute('data-card', !!f);
    if (!f) return;
    const own = f.trick ?? trick;
    const band = TUTORIAL.find((l) => l.trick === own)?.band;
    const sticker = f.kind === 'fail' ? f.nasty ?? 'naff' : f.combo ?? own;
    // An intro is just the lesson's line: the bubble's head already shows its sticker and name.
    const intro = f.kind === 'intro';
    cardIcon.innerHTML = sticker && !intro ? trickIcon(sticker, band).join('') : '';
    cardTitle.hidden = intro;
    cardTerm.hidden = intro;
    cardBox.dataset.kind = f.kind;
    cardNote.hidden = f.kind !== 'fail';
    cardText.hidden = !f.text;
    cardTitle.textContent = f.title;
    cardTerm.textContent = f.term;
    cardText.textContent = f.text;
  }

  let lastIcon = '';
  let progressItems: readonly Progress[] = [];
  /** The lesson's own tricks (a combo's parts): only their bars show, never a guide for something else. */
  let ownTricks: { trick: string | null; keys: Set<string> } = { trick: null, keys: new Set() };

  /** The lesson's tricks under way as bars, two at most: the coach's own hint line says what to do, so the rows don't. */
  function renderProgress() {
    const rows = progressItems
      .filter((p) => p.unit !== 'tip' && (p.id === ownTricks.trick || ownTricks.keys.has(p.key) || ownTricks.keys.has(p.id)))
      .slice(0, 2)
      .map((p) => progressRow({ ...p, hint: undefined }));
    meters.replaceChildren(...rows);
    progressEmpty.hidden = rows.length > 0 || !hint.hidden;
  }

  /** The engine's progress for tricks under way (empty when none is). */
  function setProgress(items: readonly Progress[]) {
    progressItems = items;
    renderProgress();
  }

  function render(v: TutorView) {
    on = v.on;
    button.setAttribute('aria-pressed', String(v.on));
    bubble.hidden = !v.on;
    side.hidden = !v.on || place !== 'deck';
    renderCard(v.on ? v.card : null, v.combo ?? v.trick);
    if (!v.on) return;
    bubble.dataset.tone = v.tone;
    const lesson = TUTORIAL[v.lesson];
    const group = v.group ?? (lesson ? lessonGroup(lesson) : null);
    if (group) {
      bubble.dataset.group = group;
      setStripe(bubble, group);
      setStripe(side, group);
    }
    const iconKey = v.combo ?? (v.trick ? `${v.trick}:${lesson?.band ?? ''}` : '');
    if (iconKey !== lastIcon) {
      icon.innerHTML = v.combo ? trickIcon(v.combo).join('') : v.trick ? trickIcon(v.trick, lesson?.band).join('') : '';
      lastIcon = iconKey;
    }
    const done = v.tone === 'done';
    // The squares and the count cover the group being taught.
    const inGroup = v.stars.map((_, i) => i).filter((i) => !group || !TUTORIAL[i] || lessonGroup(TUTORIAL[i]) === group);
    const at = inGroup.indexOf(v.lesson);
    count.textContent = done ? (group ? GROUP_LABEL[group] : 'Lessons') : `${group ? GROUP_LABEL[group] : 'Lesson'} ${at + 1}/${inGroup.length}`;
    title.textContent = done ? 'All done' : v.title;
    skip.hidden = done;
    reset.hidden = done;
    again.hidden = !done && !inGroup.every((i) => v.stars[i] !== null);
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
    ownTricks = { trick: v.trick, keys: new Set(v.combo ? comboParts(v.combo) : []) };
    renderProgress();
    const plan = v.plan ?? [];
    const shown = planWindow(plan);
    const doneCount = plan.filter((p) => p.state === 'done').length;
    planTitle.textContent = plan.length ? `The plan · ${Math.min(plan.length, doneCount + 1)}/${plan.length}` : 'The plan';
    planList.replaceChildren(...shown.map((p) => {
      const li = el('li', 'dojo-lesson-plan-step');
      li.append(el('span', '', p.text));
      li.dataset.state = p.state;
      if (p.state === 'now') li.setAttribute('aria-current', 'step');
      return li;
    }));
    trimPlan();
    stars.replaceChildren(
      ...inGroup.map((i) => {
        const s = v.stars[i];
        const li = el('li', 'dojo-tutorial-star');
        const skipped = s === null && !!v.skipped?.[i];
        li.dataset.stars = s === null ? 'none' : String(s);
        if (skipped) li.dataset.skipped = 'true';
        const current = i === v.lesson && !done;
        if (current) li.dataset.current = 'true';
        const name = TUTORIAL[i] ? lessonTitle(TUTORIAL[i]) : `Lesson ${i + 1}`;
        const state = skipped ? 'skipped' : s === null ? 'not yet' : `${s} of 3 stars`;
        const go = el('button', 'dojo-tutorial-star-go');
        go.type = 'button';
        go.setAttribute('aria-label', current ? `${name}: ${state}` : `${name}: ${state}. Go to this lesson`);
        if (current) go.setAttribute('aria-current', 'step');
        go.disabled = current || !onGoTo;
        go.addEventListener('mousedown', (e) => e.preventDefault());
        go.addEventListener('click', () => onGoTo?.(i));
        li.append(go);
        return li;
      }),
    );
    fit();
  }

  return { button, bubble, side, card: cardBox, picker, render, setProgress, setPlace, place: () => place, openPicker, closePicker, isPickerOpen: () => !picker.hidden };
}

export type Tutorial = ReturnType<typeof createTutorial>;
