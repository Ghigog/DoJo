import { createButton } from '../controls';
import { keyCap } from '../key-hints/key-hints';
import { clockWords, DANGER_SECONDS, DANGER_SHARE, type SurvivalView } from '../../game/survival/survival';
import './survival.css';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const fmt = (n: number) => Math.round(n).toLocaleString('en-GB');

/** The header's "V Survival" switch, beside Auto mix: pressed while a survival set runs. */
export function createSurvivalButton({ onToggle }: { onToggle: () => void }) {
  const button = el('button', 'app-auto-mix app-survival');
  button.type = 'button';
  button.setAttribute('aria-label', 'Survival: keep up with a rising points goal');
  button.setAttribute('aria-description', 'Fall under half the goal for five minutes and the set is over.');
  button.setAttribute('aria-pressed', 'false');
  button.append(keyCap('V', { always: true }), ' Survival');
  button.addEventListener('mousedown', (e) => e.preventDefault()); // keep Space for Play / pause
  button.addEventListener('click', () => onToggle());
  return {
    el: button,
    setOn(on: boolean) {
      button.setAttribute('aria-pressed', String(on));
    },
  };
}

/**
 * The survival meter, in the score board's place while a set runs: an ink band with the time survived (or, under
 * half the goal, the time left before the set ends) and the score over the goal, and a bar of the score against
 * the goal with the half-way line marked. The goal rises all the time, so the bar drains; banked lines fill it.
 */
export function createSurvivalMeter() {
  const root = el('div', 'dojo-survival');
  root.hidden = true;
  root.setAttribute('role', 'meter');
  root.setAttribute('aria-valuemin', '0');
  root.setAttribute('aria-valuemax', '100');
  const head = el('div', 'dojo-survival-head');
  const label = el('span', 'dojo-survival-label', 'Survival');
  const time = el('span', 'dojo-survival-time');
  const read = el('span', 'dojo-survival-read');
  head.append(label, time, read);
  const track = el('div', 'dojo-survival-track');
  const fill = el('div', 'dojo-survival-fill');
  track.append(fill);
  track.style.setProperty('--half', String(DANGER_SHARE));
  root.append(head, track);
  return {
    el: root,
    render(v: SurvivalView) {
      root.hidden = v.phase === 'off';
      if (root.hidden) return;
      const share = v.phase === 'waiting' ? 0 : v.goal > 0 ? Math.min(1, v.score / v.goal) : 1;
      fill.style.setProperty('--share', String(share));
      root.dataset.state = v.phase === 'waiting' ? 'waiting' : v.danger ? 'danger' : share >= 1 ? 'ahead' : 'safe';
      if (v.phase === 'waiting') {
        label.textContent = 'Survival';
        time.textContent = '';
        read.textContent = 'Press play';
      } else if (v.danger) {
        label.textContent = 'Out in';
        time.textContent = clockWords(v.dangerLeft);
        read.textContent = `${fmt(v.score)}/${fmt(v.goal)}`;
      } else {
        label.textContent = 'Survival';
        time.textContent = clockWords(v.elapsed);
        read.textContent = `${fmt(v.score)}/${fmt(v.goal)}`;
      }
      root.setAttribute('aria-valuenow', String(Math.round(share * 100)));
      root.setAttribute(
        'aria-label',
        v.phase === 'waiting'
          ? 'Survival: the clock starts when a track plays'
          : `Survival ${clockWords(v.elapsed)}: ${fmt(v.score)} of a ${fmt(v.goal)} point goal${v.danger ? `, out in ${clockWords(v.dangerLeft)}` : ''}`,
      );
    },
  };
}

/**
 * The card when a set ends: how long the DJ lasted, the score against the goal, and the best. Go again (Enter)
 * starts a new set; Free play (Esc) puts it away.
 */
export function createSurvivalOut({ onAgain, onClose }: { onAgain: () => void; onClose: () => void }) {
  const root = el('div', 'dojo-survival-out');
  root.hidden = true;
  const card = el('section', 'panel dojo-survival-out-card');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'dojo-survival-out-title');
  const bar = el('header', 'panel-bar dojo-survival-out-bar');
  const title = el('h2', 'dojo-survival-out-title', 'Dropped out');
  title.id = 'dojo-survival-out-title';
  bar.append(title);
  const body = el('div', 'dojo-survival-out-body');
  const lasted = el('p', 'dojo-survival-out-lasted');
  const lastedWord = el('span', 'dojo-survival-out-word', 'You lasted');
  const lastedTime = el('strong', 'dojo-survival-out-time');
  lasted.append(lastedWord, lastedTime);
  const why = el('p', 'dojo-survival-out-why');
  const stats = el('dl', 'dojo-survival-out-stats');
  const stat = (name: string) => {
    const box = el('div', 'dojo-survival-out-stat');
    const value = el('dd', '');
    box.append(el('dt', '', name), value);
    stats.append(box);
    return value;
  };
  const scoreValue = stat('Score');
  const goalValue = stat('Goal');
  const bestValue = stat('Best');
  const bestName = bestValue.previousElementSibling as HTMLElement;
  const buttons = el('div', 'dojo-survival-out-buttons');
  const again = createButton({ label: 'Go again', tool: 'cue', onPress: () => onAgain() });
  const free = createButton({ label: 'Free play', tool: 'volume', onPress: () => onClose() });
  again.el.append(keyCap('Enter', { always: true }));
  free.el.append(keyCap('Esc', { always: true }));
  buttons.append(again.el, free.el);
  body.append(lasted, why, stats, buttons);
  card.append(bar, body);
  root.append(card);
  root.addEventListener('pointerdown', (e) => {
    if (e.target === root) onClose();
  });
  return {
    el: root,
    isOpen: () => !root.hidden,
    show(v: SurvivalView) {
      lastedTime.textContent = clockWords(v.elapsed);
      why.textContent = `Under half the goal for ${DANGER_SECONDS / 60} minutes: the floor emptied.`;
      scoreValue.textContent = fmt(v.score);
      goalValue.textContent = fmt(v.goal);
      bestValue.textContent = clockWords(v.best);
      bestName.textContent = v.newBest ? 'New best!' : 'Best';
      card.dataset.best = String(v.newBest);
      root.hidden = false;
    },
    hide() {
      root.hidden = true;
    },
  };
}
