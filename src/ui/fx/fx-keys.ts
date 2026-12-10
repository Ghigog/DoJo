import type { FxPad } from './fx-pad';

type DeckId = 'A' | 'B';

export interface FxKeysOptions {
  pads: Record<DeckId, Pick<FxPad, 'hold' | 'follow' | 'release' | 'toggleBypass'>>;
  /** The key (lower case) that holds each deck's FX pad. */
  keys: Record<DeckId, string>;
  /** A press shorter than this, with the mouse still, is a tap: it toggles Bypass. */
  tapMs?: number;
  target?: Window;
}

/** Pointer travel (px) that turns a short press into a hold. */
const MOVE_PX = 4;
export const TAP_MS = 180;

/** Keys go to the page's own fields, sheets and the crate before the FX keys. */
function ignored(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return true;
  const t = e.target instanceof Element ? e.target : null;
  return !!t?.closest(
    'input:not([type=range]), textarea, select, [contenteditable]:not([contenteditable=false]), .dojo-shortcuts, .dojo-crate, .dojo-genres',
  );
}

/**
 * Hold an FX key: the deck's FX grid floats under the mouse and the effect plays (through
 * Bypass) while the key is down; the mouse moves the puck. A quick tap toggles Bypass.
 */
export function createFxKeys({ pads, keys, tapMs = TAP_MS, target = window }: FxKeysOptions) {
  let pointer = { x: target.innerWidth / 2, y: target.innerHeight / 2 };
  type Press = { deck: DeckId; held: boolean; from: { x: number; y: number }; timer: ReturnType<typeof setTimeout> };
  let press: Press | null = null;

  const deckFor = (key: string): DeckId | null =>
    key === keys.A ? 'A' : key === keys.B ? 'B' : null;

  const startHold = (p: Press) => {
    if (p.held) return;
    p.held = true;
    clearTimeout(p.timer);
    pads[p.deck].hold(pointer);
  };

  const onMove = (e: PointerEvent | MouseEvent) => {
    pointer = { x: e.clientX, y: e.clientY };
    if (!press) return;
    if (!press.held && Math.hypot(pointer.x - press.from.x, pointer.y - press.from.y) > MOVE_PX) {
      startHold(press);
    }
    if (press.held) pads[press.deck].follow(pointer);
  };

  const onDown = (e: KeyboardEvent) => {
    const deck = deckFor(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    if (!deck || ignored(e) || e.shiftKey) return;
    e.preventDefault();
    if (e.repeat || press) return;
    const p: Press = { deck, held: false, from: pointer, timer: setTimeout(() => startHold(p), tapMs) };
    press = p;
  };

  const end = (tap: boolean) => {
    if (!press) return;
    const p = press;
    press = null;
    clearTimeout(p.timer);
    if (p.held) pads[p.deck].release();
    else if (tap) pads[p.deck].toggleBypass();
  };

  const onUp = (e: KeyboardEvent) => {
    if (!press) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (deckFor(key) !== press.deck) return;
    e.preventDefault();
    end(true);
  };
  const onBlur = () => end(false);

  return {
    install() {
      target.addEventListener('keydown', onDown);
      target.addEventListener('keyup', onUp);
      target.addEventListener('pointermove', onMove as EventListener);
      target.addEventListener('blur', onBlur);
    },
    destroy() {
      end(false);
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('pointermove', onMove as EventListener);
      target.removeEventListener('blur', onBlur);
    },
  };
}
