import './key-hints.css';

/**
 * Keyboard hints drawn on the controls themselves: small paper key caps ("U", "Space"...).
 * They are decoration (aria-hidden; the controls keep their titles and labels) and only show
 * while the page root carries `data-key-hints="on"`. Caps marked `deck` show only on the
 * selected deck and mixer strip (the one with `data-active`), so they follow ←/→.
 */
export function keyCap(text: string, options: { corner?: boolean; always?: boolean } = {}): HTMLElement {
  const cap = document.createElement('kbd');
  cap.className = 'dojo-key';
  if (options.corner) cap.classList.add('is-corner');
  if (options.always) cap.classList.add('is-always');
  cap.textContent = text;
  cap.setAttribute('aria-hidden', 'true');
  return cap;
}

const STORAGE_KEY = 'dojo.key-hints';

export interface KeyHints {
  isOn(): boolean;
  setOn(on: boolean): void;
  toggle(): boolean;
  /** Called after every change. */
  onChange(listener: (on: boolean) => void): void;
}

/** The on/off switch for the hints, remembered in localStorage. On by default. */
export function createKeyHints(root: HTMLElement, storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): KeyHints {
  let on = storage?.getItem(STORAGE_KEY) !== '0';
  const listeners: ((on: boolean) => void)[] = [];
  const apply = () => root.setAttribute('data-key-hints', on ? 'on' : 'off');
  apply();
  const hints: KeyHints = {
    isOn: () => on,
    setOn(next) {
      on = next;
      try {
        storage?.setItem(STORAGE_KEY, on ? '1' : '0');
      } catch {
        // Storage full or blocked: the choice lasts until reload.
      }
      apply();
      for (const listener of listeners) listener(on);
    },
    toggle() {
      hints.setOn(!on);
      return on;
    },
    onChange: (listener) => void listeners.push(listener),
  };
  return hints;
}

function safeStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}
