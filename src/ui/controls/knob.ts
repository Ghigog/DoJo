import {
  createBubble,
  makeReset,
  onWheelNotches,
  onDoubleActivate,
  onSecondaryReset,
  snap,
  toolAttr,
  type RangeControl,
  type RangeOptions,
} from './shared';

/** Pixels of vertical drag that sweep the whole range. */
const DRAG_PIXELS = 160;
const SWEEP_DEGREES = 270;
const PAGE_STEPS = 10;

export interface KnobOptions extends RangeOptions {
  /** Two faint dashes outside the dial where its turn stops (min and max). */
  stops?: boolean;
}

export function createKnob(options: KnobOptions): RangeControl {
  const { min, max, step } = options;
  const wheelStep = options.wheelStep ?? step;
  const format = options.format ?? String;
  const pageStep = Math.max(step, ((max - min) / PAGE_STEPS) || step);

  const el = document.createElement('div');
  el.className = 'dojo-control dojo-knob';
  toolAttr(el, options.tool);
  el.tabIndex = 0;
  el.setAttribute('role', 'slider');
  el.setAttribute('aria-label', options.label);
  el.setAttribute('aria-orientation', 'vertical');
  el.setAttribute('aria-valuemin', String(min));
  el.setAttribute('aria-valuemax', String(max));

  const dial = document.createElement('span');
  dial.className = 'dojo-knob-dial';
  dial.setAttribute('aria-hidden', 'true');
  const bubble = createBubble();
  el.append(dial, bubble);
  if (options.stops) {
    for (const end of ['min', 'max']) {
      const stop = document.createElement('span');
      stop.className = 'dojo-knob-stop';
      stop.dataset.end = end;
      stop.setAttribute('aria-hidden', 'true');
      el.prepend(stop);
    }
  }

  let value = min;
  let disabled = false;

  const render = () => {
    const fraction = (value - min) / (max - min);
    el.style.setProperty('--angle', `${(fraction - 0.5) * SWEEP_DEGREES}deg`);
    el.setAttribute('aria-valuenow', String(value));
    el.setAttribute('aria-valuetext', format(value));
    bubble.textContent = format(value);
  };
  const set = (next: number) => {
    value = snap(next, min, max, step);
    render();
  };
  /** User-driven change: notify only when the value moved. */
  const change = (next: number) => {
    const before = value;
    set(next);
    if (value !== before) options.onInput(value);
  };

  set(options.value);

  el.addEventListener('keydown', (e) => {
    if (disabled) return;
    const keys: Record<string, () => number> = {
      ArrowUp: () => value + wheelStep,
      ArrowRight: () => value + wheelStep,
      ArrowDown: () => value - wheelStep,
      ArrowLeft: () => value - wheelStep,
      PageUp: () => value + pageStep,
      PageDown: () => value - pageStep,
      Home: () => min,
      End: () => max,
    };
    const next = keys[e.key];
    if (!next) return;
    e.preventDefault();
    change(next());
  });

  onWheelNotches(el, options, () => disabled, (delta) => change(value + delta));

  // Vertical drag, 1:1 with the pointer: no easing between pointer and value.
  let drag: { y: number; value: number } | null = null;
  el.addEventListener('pointerdown', (e) => {
    if (disabled || e.button !== 0) return;
    drag = { y: e.clientY, value };
    el.setPointerCapture?.(e.pointerId);
    el.classList.add('is-dragging');
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    change(drag.value + ((drag.y - e.clientY) / DRAG_PIXELS) * (max - min));
  });
  const endDrag = () => {
    drag = null;
    el.classList.remove('is-dragging');
  };
  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);

  const reset = makeReset(() => value, change, snap(options.defaultValue, min, max, step));
  onDoubleActivate(el, () => {
    if (!disabled) reset();
  });
  onSecondaryReset(el, reset, () => disabled);

  return {
    el,
    getValue: () => value,
    setValue: set,
    setHeld: (held) => el.classList.toggle('is-dragging', held),
    setDisabled(next) {
      disabled = next;
      if (next) endDrag();
      el.setAttribute('aria-disabled', String(next));
      el.tabIndex = next ? -1 : 0;
      el.classList.toggle('is-disabled', next);
    },
  };
}
