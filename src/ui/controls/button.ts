import { playBlip } from '../ui-sounds';
import { toolAttr, type Tool } from './shared';

export interface ButtonOptions {
  label: string;
  /** A glyph. With an icon the button is icon-only and `label` becomes its aria-label. */
  icon?: string;
  tool: Tool;
  onPress: () => void;
  onRelease?: () => void;
}

export interface ButtonControl {
  el: HTMLButtonElement;
  /** Programmatic press/release, same as a pointer or key press. */
  press(): void;
  release(): void;
  setDisabled(disabled: boolean): void;
}

const HOLD_KEYS = new Set([' ', 'Enter']);

export function createButton(options: ButtonOptions): ButtonControl {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'dojo-control dojo-button';
  toolAttr(el, options.tool);

  if (options.icon) {
    const icon = document.createElement('span');
    icon.className = 'dojo-button-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = options.icon;
    el.append(icon);
  }
  if (options.icon) {
    el.setAttribute('aria-label', options.label);
  } else {
    const text = document.createElement('span');
    text.className = 'dojo-button-label';
    text.textContent = options.label;
    el.append(text);
  }

  let held = false;
  const press = () => {
    if (held || el.disabled) return;
    held = true;
    el.classList.add('is-pressed');
    playBlip('press');
    options.onPress();
  };
  const release = () => {
    if (!held) return;
    held = false;
    el.classList.remove('is-pressed');
    options.onRelease?.();
  };

  // A mouse click must not take focus: a focused button would swallow Space (the Play / pause
  // shortcut) and press itself instead. Tab still focuses buttons for keyboard users.
  el.addEventListener('mousedown', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    press();
  });
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('pointerleave', release);
  el.addEventListener('blur', release);
  el.addEventListener('keydown', (e) => {
    if (!HOLD_KEYS.has(e.key)) return;
    e.preventDefault(); // no native click: press/release are the only events
    if (!e.repeat) press();
  });
  el.addEventListener('keyup', (e) => {
    if (!HOLD_KEYS.has(e.key)) return;
    e.preventDefault();
    release();
  });

  return {
    el,
    press,
    release,
    setDisabled(disabled) {
      if (disabled) release();
      el.disabled = disabled;
    },
  };
}
