import { BAND_LABEL, TRICKS, type Band, type TrickId } from '../../game/tricks/catalog';
import type { CallView } from '../../game/tricks/caller';
import { CALL_MULT } from '../../game/tricks/scoring';
import { multText } from '../tricks/tricks';
import { trickIcon } from '../tricks/icons';
import '../tutorial/tutorial.css';
import './coach-call.css';

/** What the coach says when it calls a trick: one short line, in the coach's voice. */
export const CALL_TEXT: Record<TrickId, string> = {
  raida: 'Ride the faders: the new one up, the old one down, over 8 beats or more.',
  blenda: 'Hold both tracks together, beatmatched, for 8 bars.',
  swop: 'Swap the {band}: the old one down, the new one up, on the same beat.',
  drop: 'Drop the new track in from its cue, fader open, right on the beat.',
  kat: 'Slam the crossfader over to the new track, on the beat.',
  wosha: 'Roll the old track\'s {band} down slowly, over 8 beats or more.',
  marsta: 'Match the tempos by ear on the tempo slider. No Sync.',
  backwud: 'Spin the old track back, then let it go quiet.',
  chop: 'Chop the old track\'s {band}: kill it and back four times in two bars, on the beats.',
  scratcha: 'Scratch the new track in and let go on the beat.',
  dabbul: 'Start the new track on a phrase with the old one, both basses up for a bar.',
};

export const callText = (id: TrickId, band?: Band) => CALL_TEXT[id].replace('{band}', band ? BAND_LABEL[band].toLowerCase() : 'band');
export const callTitle = (id: TrickId, band?: Band) => `${TRICKS[id].name}${band ? ` ${BAND_LABEL[band]}` : ''}`;
export const barsText = (bars: number) => (bars === 1 ? '1 bar left' : `${bars} bars left`);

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
  const foot = el('div', 'dojo-coach-call-foot');
  const bars = el('span', 'dojo-coach-call-bars');
  const boost = el('span', 'dojo-coach-call-boost');
  foot.append(bars, boost);
  box.append(head, text, foot);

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
    title.textContent = callTitle(id, band);
    if (v.status === 'open') {
      kicker.textContent = 'Coach calls';
      text.textContent = callText(id, band);
      bars.textContent = barsText(v.barsLeft);
      bars.dataset.final = String(v.barsLeft <= 4);
      bars.hidden = false;
      boost.textContent = `Land it: ${multText(CALL_MULT)}`;
      close.hidden = false;
    } else {
      kicker.textContent = 'Called it!';
      text.textContent = `Landed on the call: +${Math.round(v.points ?? 0).toLocaleString('en-US')} with the boost.`;
      bars.hidden = true;
      boost.textContent = `${multText(CALL_MULT)} boost`;
      close.hidden = true;
    }
  }

  return { el: box, render };
}

export type CoachCall = ReturnType<typeof createCoachCall>;
