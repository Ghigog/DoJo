import { TRICKS, type Band } from '../../game/tricks/catalog';
import type { CalledTrick, CallView } from '../../game/tricks/caller';
import { CALL_MULT } from '../../game/tricks/scoring';
import { multText } from '../tricks/tricks';
import { trickIcon } from '../tricks/icons';
import '../tutorial/tutorial.css';
import './coach-call.css';

interface CallWords {
  /** The goal, in a few words: the bubble's title. */
  head: string;
  /** What to do, with which control (never which deck). */
  how: string;
}

const KNOB: Record<Band, string> = { low: 'Low', mid: 'Mid', high: 'High' };
const SOUND: Record<Band, string> = { low: 'bass', mid: 'mids', high: 'highs' };

/**
 * What the coach says for each call: a headline (the goal) and one line on what it's for and how to do it. Every
 * transition's line starts "Transition to the other deck by …", so the call says plainly that it moves the mix
 * across (Nico); Marsta!, Blenda! and Chop! aren't transitions, so theirs say what they do instead. The line names controls
 * but never a deck (Nico): a call counts on whichever deck the DJ does it. No DJ slang: a phrase is "a new section"
 * (every 8 bars), and the double drop counts it down.
 */
export function callWords(c: CalledTrick): CallWords {
  const band = c.band ?? 'low';
  switch (c.id) {
    case 'raida':
      return { head: 'Fade to the other deck', how: 'Transition to the other deck by sliding the crossfader across over 2 bars.' };
    case 'blenda':
      // A trick, not a transition (Nico): the two tracks together, in time, one bass out.
      return { head: 'Blend both decks', how: 'Mix both tracks by playing them together, one Low down, for a bar.' };
    case 'swop':
      return { head: `Swap the ${SOUND[band]}`, how: `Transition to the other deck by swapping the ${KNOB[band]} from one deck to the other on a beat.` };
    case 'drop':
      return { head: 'Drop in the other deck', how: 'Transition to the other deck by playing it from its cue on a beat.' };
    case 'kat':
      return { head: 'Cut to the other deck', how: 'Transition to the other deck by snapping the crossfader across on a beat.' };
    case 'wosha':
      return { head: `Fade out the ${SOUND[band]}`, how: `Transition to the other deck by slowly turning a deck's ${KNOB[band]} down over 2 bars.` };
    case 'marsta':
      return { head: 'Beatmatch by ear', how: 'Get both decks to the same speed by ear, kicks lined up. No Sync.' };
    case 'backwud':
      return { head: 'Rewind a deck out', how: 'Transition to the other deck by spinning the playing deck back, then its fader down.' };
    case 'chop':
      return { head: `Chop the ${SOUND[band]}`, how: `Tease the mix by snapping a deck's ${KNOB[band]} down on the beat, 4 times in 2 bars.` };
    case 'scratcha':
      return { head: 'Scratch the other deck in', how: 'Transition to the other deck by scratching it in as you fade it up. Let go on the beat.' };
    case 'dabbul':
      return { head: 'Drop both basses together', how: 'Transition to the other deck by playing it on the count, both Lows up.' };
  }
}

/**
 * The step, led by what has to happen first: "Sync" while the decks' tempos are apart, "stop the other deck on a
 * beat" for a drop while it still rolls, "kill the other deck's Low" while both Lows are up (two basses heard
 * together for two bars is a Rank!), or "Line up the kicks" while a blend's kicks flam.
 */
export function stepText(how: string, matchFirst = false, kicksFirst = false, cueFirst = false, lowFirst = false): string {
  const parts = [
    matchFirst ? 'sync' : null,
    cueFirst ? 'stop the other deck on a beat' : null,
    lowFirst ? "kill the other deck's Low" : null,
    !matchFirst && kicksFirst ? 'line up the kicks' : null,
  ].filter((p): p is string => p !== null);
  if (!parts.length) return how;
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} first, then ${how.charAt(0).toLowerCase()}${how.slice(1)}`;
}

/** Bars left; past the window, the last-chance beats (still landable) say "Last chance". */
export const barsText = (bars: number) => (bars <= 0 ? 'Last chance' : bars === 1 ? '1 bar left' : `${bars} bars left`);
/** The double drop's count-in: "New section in 3 bars", then the last four beats. */
export function sectionText(beats: number): string {
  if (beats <= 4) return `Go in ${beats}`;
  const bars = Math.ceil(beats / 4);
  return bars === 1 ? 'New section in 1 bar' : `New section in ${bars} bars`;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/**
 * The coach's call during free play: a small speech bubble where the lesson bubble sits (lessons and calls
 * never show together), with the trick's sticker, one line on how, the bars left and the boost. Landing it closes
 * the bubble quietly (Nico: the trick card already shows the points and "Called ×1.5"; the coach just cheers);
 * running out says "Time's up" for a moment rather than vanishing. × waves the call away.
 */
export function createCoachCall({ onDismiss }: { onDismiss: () => void }) {
  const box = el('section', 'dojo-tutorial dojo-coach-call');
  box.setAttribute('aria-label', 'Coach\'s call');
  box.hidden = true;
  const head = el('div', 'dojo-tutorial-head');
  const icon = el('div', 'dojo-tutorial-icon');
  const label = el('div', 'dojo-tutorial-label');
  const kicker = el('span', 'dojo-tutorial-count');
  const title = el('span', 'dojo-tutorial-title');
  label.append(kicker, title);
  const close = el('button', 'dojo-tutorial-action is-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Not now');
  close.addEventListener('mousedown', (e) => e.preventDefault()); // keep Space for Play / pause
  close.addEventListener('click', () => onDismiss());
  head.append(icon, label, close);
  const text = el('p', 'dojo-tutorial-text');
  text.setAttribute('aria-live', 'polite');
  // A combo call's checklist: each part, ticked once landed in this mix.
  const checklist = el('ol', 'dojo-coach-call-steps');
  const foot = el('div', 'dojo-coach-call-foot');
  const bars = el('span', 'dojo-coach-call-bars');
  const section = el('span', 'dojo-coach-call-section');
  const boost = el('span', 'dojo-coach-call-boost');
  // The parts and the chips share one wrapping row, so the bubble stays short.
  foot.append(checklist, section, bars, boost);
  box.append(head, text, foot);

  let iconKey = '';

  function render(v: CallView) {
    // Landed: the trick card says it all, so the bubble goes.
    box.hidden = !v.call || !v.status || v.status === 'landed';
    if (box.hidden || !v.call || !v.status) return;
    const { id, band } = v.call;
    const key = `${id}:${band ?? ''}`;
    if (key !== iconKey) {
      icon.innerHTML = trickIcon(id, band).join('');
      iconKey = key;
    }
    box.dataset.status = v.status;
    box.dataset.combo = String(Boolean(v.combo));
    checklist.hidden = !v.combo;
    checklist.setAttribute('aria-label', v.combo ? `${v.combo.name}: parts` : '');
    checklist.replaceChildren(...(v.combo?.steps ?? []).map((step) => {
      const item = el('li', 'dojo-coach-call-step', step.label);
      item.dataset.done = String(step.done);
      return item;
    }));
    const words = callWords(v.call);
    title.textContent = words.head;
    section.hidden = v.status !== 'open' || v.sectionIn === null;
    if (v.sectionIn !== null) {
      section.textContent = sectionText(v.sectionIn);
      section.dataset.final = String(v.sectionIn <= 4);
    }
    if (v.status === 'open') {
      // The trick's name stays small above the goal, so the DJ learns it without having to decode it.
      kicker.textContent = v.combo ? `${TRICKS[id].name} for ${v.combo.name}` : `Coach calls ${TRICKS[id].name}`;
      text.textContent = stepText(words.how, v.matchFirst, v.kicksFirst, v.cueFirst, v.lowFirst);
      bars.textContent = barsText(v.barsLeft);
      bars.dataset.final = String(v.barsLeft <= 4);
      bars.hidden = false;
      boost.textContent = `Land it: ${multText(CALL_MULT)}`;
      close.hidden = false;
    } else {
      // Ran out: said for a moment, so the call doesn't just vanish mid-move.
      kicker.textContent = `Coach called ${TRICKS[id].name}`;
      text.textContent = 'Time\'s up. Another call soon.';
      bars.hidden = true;
      boost.textContent = `${multText(CALL_MULT)} missed`;
      close.hidden = false;
    }
  }

  return { el: box, render };
}

export type CoachCall = ReturnType<typeof createCoachCall>;
