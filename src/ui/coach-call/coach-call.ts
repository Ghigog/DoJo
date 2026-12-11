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
  /** What to do, with which control on which deck. */
  how: string;
}

const KNOB: Record<Band, string> = { low: 'Low', mid: 'Mid', high: 'High' };
const SOUND: Record<Band, string> = { low: 'bass', mid: 'mids', high: 'highs' };

/**
 * What the coach says for each call: a headline (the goal) and one line on what to do, naming the decks and the
 * controls. No DJ slang: a phrase is "a new section" (every 8 bars), and the double drop counts it down.
 */
export function callWords(c: CalledTrick): CallWords {
  const o = `deck ${c.out ?? 'A'}`;
  const i = `deck ${c.in ?? 'B'}`;
  const band = c.band ?? 'low';
  const knob = `${KNOB[band]} knob`;
  switch (c.id) {
    case 'raida':
      return { head: `Fade over to ${i}`, how: `Slide the crossfader slowly over to ${i} (or bring ${i}'s fader up and ${o}'s down), over 2 bars or more. Keep moving one way.` };
    case 'blenda':
      return { head: 'Play both decks at once', how: `Keep both decks heard, kicks landing together (Sync, then nudge), with ${i}'s Low knob down for 3 bars.` };
    case 'swop':
      return { head: `Swap the ${SOUND[band]}`, how: `Start with ${i}'s ${knob} down. Then, on one beat, turn ${o}'s ${knob} down and ${i}'s up.` };
    case 'drop':
      return { head: `Start ${i} on the beat`, how: `With ${i} paused at its cue, open its fader, then press Play right on a beat of ${o}.` };
    case 'kat':
      return { head: `Cut to ${i}`, how: `Slam the crossfader all the way over to ${i} in one quick move, on a beat.` };
    case 'wosha':
      return { head: `Fade out ${o}'s ${SOUND[band]}`, how: `Turn ${o}'s ${knob} down slowly and evenly, over 2 bars or more.` };
    case 'marsta':
      return { head: 'Beatmatch by ear', how: `No Sync: move ${i}'s Tempo slider until it keeps pace with ${o}, then nudge until the kicks land together. Fader down is fine.` };
    case 'backwud':
      return { head: `Rewind ${o} out`, how: `Spin ${o}'s record backwards, fast, then pull its fader down within 2 beats.` };
    case 'chop':
      return { head: `Chop ${o}'s ${SOUND[band]}`, how: `Flick ${o}'s ${knob} all the way down and back up, 4 times in 2 bars, each on a beat.` };
    case 'scratcha':
      return { head: `Scratch ${i} in`, how: `With ${i} playing, open its fader, rock its record back and forth, then let go on a beat of ${o} while ${i}'s playhead is blue.` };
    case 'dabbul':
      return {
        head: 'Drop both basses together',
        how: `With ${i} paused at its cue, press Play the moment ${o} starts a new section (count below). Keep both Low knobs up for 1 bar.`,
      };
  }
}

export const barsText = (bars: number) => (bars === 1 ? '1 bar left' : `${bars} bars left`);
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
 * never show together), with the trick's sticker, one line on how, the bars left and the boost. Landing it
 * turns the bubble into "Called it!" with the boosted points for a few seconds. × waves the call away.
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
  close.title = 'Not now';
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
  foot.append(section, bars, boost);
  box.append(head, text, checklist, foot);

  let iconKey = '';

  function render(v: CallView) {
    box.hidden = !v.call || !v.status;
    if (!v.call || !v.status) return;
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
    title.title = words.head;
    section.hidden = v.status !== 'open' || v.sectionIn === null;
    if (v.sectionIn !== null) {
      section.textContent = sectionText(v.sectionIn);
      section.dataset.final = String(v.sectionIn <= 4);
    }
    if (v.status === 'open') {
      // The trick's name stays small above the goal, so the DJ learns it without having to decode it.
      kicker.textContent = v.combo ? `${TRICKS[id].name} for ${v.combo.name}` : `Coach calls ${TRICKS[id].name}`;
      text.textContent = words.how;
      bars.textContent = barsText(v.barsLeft);
      bars.dataset.final = String(v.barsLeft <= 4);
      bars.hidden = false;
      boost.textContent = `Land it: ${multText(CALL_MULT)}`;
      close.hidden = false;
    } else {
      kicker.textContent = `Called it! ${TRICKS[id].name}`;
      text.textContent = `Landed on the call: +${Math.round(v.points ?? 0).toLocaleString('en-US')} with the boost.`;
      bars.hidden = true;
      boost.textContent = `${multText(CALL_MULT)} boost`;
      close.hidden = true;
    }
  }

  return { el: box, render };
}

export type CoachCall = ReturnType<typeof createCoachCall>;
