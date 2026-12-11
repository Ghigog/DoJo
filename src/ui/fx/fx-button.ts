import type { FxPad } from './fx-pad';
import { TAP_MS } from './fx-keys';

export interface FxButtonOptions {
  deck: 'A' | 'B';
  pad: Pick<FxPad, 'hold' | 'follow' | 'release'>;
  /** A tap: open (or close) the deck's FX pad. */
  onTap: () => void;
  /** A press shorter than this, with the finger still, is a tap. */
  tapMs?: number;
}

/** Finger travel (px) that turns a short press into a hold. */
const MOVE_PX = 6;

/**
 * The phone's FX button (the pad itself is hidden on phones). A tap opens the deck's FX pad;
 * press and hold floats the XY grid under the finger and plays the effect until the finger
 * lifts, sliding the finger moves the puck. The same throw as holding T / Y on a keyboard.
 */
export function createFxButton({ deck, pad, onTap, tapMs = TAP_MS }: FxButtonOptions) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'dojo-control dojo-button dojo-deck-fx';
  el.dataset.tool = 'fx';
  el.dataset.coach = `${deck}:fx`;
  el.textContent = 'FX';
  el.setAttribute('aria-label', `Deck ${deck} effects`);
  el.setAttribute('aria-expanded', 'false');
  el.title = 'Tap: the effects pad. Press and hold: play the effect, slide to change it';

  type Press = { id: number; from: { x: number; y: number }; at: { x: number; y: number }; held: boolean; timer: ReturnType<typeof setTimeout> };
  let press: Press | null = null;

  const startHold = (p: Press) => {
    if (p.held) return;
    p.held = true;
    clearTimeout(p.timer);
    el.classList.add('is-held');
    pad.hold(p.at);
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || press) return;
    e.preventDefault();
    el.setPointerCapture?.(e.pointerId);
    const at = { x: e.clientX, y: e.clientY };
    const p: Press = { id: e.pointerId, from: at, at, held: false, timer: setTimeout(() => startHold(p), tapMs) };
    press = p;
  });
  el.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    press.at = { x: e.clientX, y: e.clientY };
    if (!press.held && Math.hypot(press.at.x - press.from.x, press.at.y - press.from.y) > MOVE_PX) startHold(press);
    if (press.held) pad.follow(press.at);
  });
  const end = (e: PointerEvent, tap: boolean) => {
    if (!press || e.pointerId !== press.id) return;
    const p = press;
    press = null;
    clearTimeout(p.timer);
    el.classList.remove('is-held');
    if (p.held) pad.release();
    else if (tap) onTap();
  };
  el.addEventListener('pointerup', (e) => end(e, true));
  el.addEventListener('pointercancel', (e) => end(e, false));
  // A long press must not open the phone's own menu, and the keyboard still opens the pad.
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('click', (e) => {
    if (e.detail === 0) onTap();
  });

  return {
    el,
    setOpen(open: boolean) {
      el.setAttribute('aria-expanded', String(open));
      el.classList.toggle('is-on', open);
    },
  };
}
