import { playBlip } from '../ui-sounds';
import { createWheelAccumulator, wheelDelta, wheelDirection } from './wheel';

export type Tool = 'cue' | 'tempo' | 'volume' | 'eq-low' | 'eq-mid' | 'eq-high' | 'crossfader' | 'fx';

export interface RangeOptions {
  label: string;
  min: number;
  max: number;
  step: number;
  /** Change per mouse-wheel notch (and knob arrow key). Defaults to `step`; Shift uses `step`. */
  wheelStep?: number;
  value: number;
  defaultValue: number;
  tool: Tool;
  format?: (value: number) => string;
  onInput: (value: number) => void;
}

export interface RangeControl {
  el: HTMLElement;
  getValue(): number;
  /** Sets the value without calling onInput. */
  setValue(value: number): void;
  setDisabled(disabled: boolean): void;
  /** Shows the pressed (is-dragging) look, for moves driven from outside the pointer. */
  setHeld(held: boolean): void;
}

/** Clamp to [min, max] and snap to the step grid. */
export function snap(value: number, min: number, max: number, step: number): number {
  const snapped = min + Math.round((value - min) / step) * step;
  const decimals = (String(step).split('.')[1] ?? '').length;
  return Math.min(max, Math.max(min, Number(snapped.toFixed(decimals))));
}

export function toolAttr(el: HTMLElement, tool: Tool): void {
  el.dataset.tool = tool;
}

const DOUBLE_TAP_MS = 300;

/** Double-click for a mouse, double-tap for touch and pen. Calls `reset` once per gesture. */
export function onDoubleActivate(el: HTMLElement, reset: () => void): void {
  let lastTap = 0;
  el.addEventListener('dblclick', reset);
  el.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') return;
    if (e.timeStamp - lastTap < DOUBLE_TAP_MS) {
      lastTap = 0;
      reset();
    } else {
      lastTap = e.timeStamp;
    }
  });
}

/**
 * Right-click resets, like double-click. An enabled control never shows the browser menu.
 * A touch or pen long-press also fires contextmenu: cancel the menu but do not reset.
 */
export function onSecondaryReset(el: HTMLElement, reset: () => void, isDisabled: () => boolean): void {
  let lastPointerType = 'mouse';
  el.addEventListener('pointerdown', (e) => {
    lastPointerType = e.pointerType;
  });
  el.addEventListener('contextmenu', (e) => {
    if (isDisabled()) return;
    e.preventDefault();
    if (lastPointerType === 'mouse') reset();
  });
}

export function createBubble(): HTMLOutputElement {
  const bubble = document.createElement('output');
  bubble.className = 'dojo-bubble';
  bubble.setAttribute('aria-hidden', 'true');
  return bubble;
}

/** Shared reset: returns to defaultValue only when it changes something. */
export function makeReset(
  get: () => number,
  apply: (value: number) => void,
  defaultValue: number,
): () => void {
  return () => {
    if (get() === defaultValue) return;
    apply(defaultValue);
    playBlip('reset');
  };
}

/** Pixel-mode scroll that turns a range control by one notch (a trackpad swipe covers the range quickly). */
const RANGE_PIXELS_PER_NOTCH = 40;

/** How long the value bubble stays after the last wheel turn. */
const WHEELING_MS = 800;

const isMac =
  (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform === 'macOS' ||
  /Mac/.test(navigator.platform);

/**
 * Wheel over a control: turns by whole notches, Shift for fine `step`. Page never scrolls over it.
 * A `horizontal` control also turns on sideways swipes (see `wheelDelta`).
 */
export function onWheelNotches(
  el: HTMLElement,
  options: { step: number; wheelStep?: number; horizontal?: boolean },
  isDisabled: () => boolean,
  turn: (delta: number) => void,
): void {
  const wheel = createWheelAccumulator(RANGE_PIXELS_PER_NOTCH);
  let wheelingTimer: ReturnType<typeof setTimeout> | undefined;
  el.addEventListener(
    'wheel',
    (e) => {
      if (isDisabled()) return;
      e.preventDefault();
      const inverted = 'webkitDirectionInvertedFromDevice' in e ? Boolean(e.webkitDirectionInvertedFromDevice) : undefined;
      const direction = wheelDirection({ invertedFromDevice: inverted, isMac });
      const deltaY = wheelDelta({
        deltaX: e.deltaX,
        deltaY: e.deltaY,
        shiftKey: e.shiftKey,
        direction,
        horizontal: options.horizontal ?? false,
      });
      const notches = wheel.add({ deltaY, deltaMode: e.deltaMode });
      if (!notches) return;
      turn(notches * (e.shiftKey ? options.step : (options.wheelStep ?? options.step)));
      // Show the value bubble while scrolling (not the pressed look of is-dragging).
      el.classList.add('is-wheeling');
      clearTimeout(wheelingTimer);
      wheelingTimer = setTimeout(() => el.classList.remove('is-wheeling'), WHEELING_MS);
    },
    { passive: false },
  );
}
