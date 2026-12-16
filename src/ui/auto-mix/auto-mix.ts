import { keyCap } from '../key-hints/key-hints';
import './auto-mix.css';

/** The header's "P Auto mix" switch: pressed while the coach mixes by himself. */
export function createAutoMixButton({ onToggle }: { onToggle: () => void }) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'app-auto-mix';
  el.setAttribute('aria-label', 'Auto mix: the coach mixes by himself');
  el.setAttribute('aria-description', 'Touch any control to take the mix back.');
  el.setAttribute('aria-pressed', 'false');
  el.append(keyCap('P', { always: true }), ' Auto mix');
  el.addEventListener('mousedown', (e) => e.preventDefault()); // keep Space for Play / pause
  el.addEventListener('click', () => onToggle());
  return {
    el,
    setOn(on: boolean) {
      el.setAttribute('aria-pressed', String(on));
    },
  };
}

/**
 * The coach's bubble while he mixes: "Auto mix" over one short line of what he's doing ("Night Bus in 6 bars",
 * "Kat! into Rebar"). It stays up as long as auto mix is on and never takes a pointer.
 */
export function createAutoMixStatus() {
  const el = document.createElement('p');
  el.className = 'dojo-auto-mix-status';
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  const head = document.createElement('strong');
  head.textContent = 'Auto mix';
  const line = document.createElement('span');
  el.append(head, line);
  return {
    el,
    render(view: { on: boolean; line: string }) {
      el.hidden = !view.on;
      line.textContent = view.line;
    },
    isShowing: () => !el.hidden,
  };
}
