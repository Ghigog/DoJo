import {
  createBubble,
  makeReset,
  onDoubleActivate,
  snap,
  toolAttr,
  type RangeControl,
  type RangeOptions,
} from './shared';

export interface SliderOptions extends RangeOptions {
  orientation: 'horizontal' | 'vertical';
}

export function createSlider(options: SliderOptions): RangeControl {
  const { min, max, step, orientation } = options;
  const format = options.format ?? String;

  const el = document.createElement('div');
  el.className = `dojo-control dojo-slider is-${orientation}`;
  toolAttr(el, options.tool);

  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.setAttribute('aria-label', options.label);
  input.setAttribute('aria-orientation', orientation);
  const bubble = createBubble();
  el.append(input, bubble);

  const render = () => {
    const value = Number(input.value);
    el.style.setProperty('--fill', String((value - min) / (max - min)));
    input.setAttribute('aria-valuetext', format(value));
    bubble.textContent = format(value);
  };
  const set = (value: number) => {
    input.value = String(snap(value, min, max, step));
    render();
  };

  set(options.value);

  input.addEventListener('input', () => {
    render();
    options.onInput(Number(input.value));
  });
  input.addEventListener('pointerdown', () => el.classList.add('is-dragging'));
  for (const type of ['pointerup', 'pointercancel', 'blur'] as const) {
    input.addEventListener(type, () => el.classList.remove('is-dragging'));
  }

  const reset = makeReset(
    () => Number(input.value),
    (value) => {
      set(value);
      options.onInput(Number(input.value));
    },
    snap(options.defaultValue, min, max, step),
  );
  onDoubleActivate(input, reset);

  return {
    el,
    getValue: () => Number(input.value),
    setValue: set,
    setDisabled(disabled) {
      input.disabled = disabled;
      el.classList.toggle('is-disabled', disabled);
    },
  };
}
