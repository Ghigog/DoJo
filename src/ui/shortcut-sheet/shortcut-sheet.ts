import { createButton } from '../controls';
import './shortcut-sheet.css';

export interface ShortcutRow {
  keys: string[];
  action: string;
}

export interface ShortcutSheetOptions {
  rows: ShortcutRow[];
}

export interface ShortcutSheet {
  el: HTMLElement;
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
}

let sheetCount = 0;

export function createShortcutSheet(options: ShortcutSheetOptions): ShortcutSheet {
  const titleId = `dojo-shortcuts-title-${sheetCount++}`;

  const el = document.createElement('div');
  el.className = 'dojo-shortcuts';
  el.hidden = true;

  const card = document.createElement('section');
  card.className = 'panel dojo-shortcuts-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', titleId);

  const bar = document.createElement('header');
  bar.className = 'panel-bar dojo-shortcuts-bar';
  const title = document.createElement('h2');
  title.id = titleId;
  title.className = 'dojo-shortcuts-title';
  title.textContent = 'Shortcuts';
  const closeButton = createButton({ label: 'Close', tool: 'crossfader', onPress: () => close() });
  closeButton.el.classList.add('dojo-shortcuts-close');
  bar.append(title, closeButton.el);

  const list = document.createElement('ul');
  list.className = 'dojo-shortcuts-list';
  for (const row of options.rows) {
    const item = document.createElement('li');
    item.className = 'dojo-shortcuts-row';
    const keys = document.createElement('span');
    keys.className = 'dojo-shortcuts-keys';
    row.keys.forEach((key, i) => {
      if (i > 0) {
        const sep = document.createElement('span');
        sep.className = 'dojo-shortcuts-sep';
        sep.textContent = '/';
        sep.setAttribute('aria-hidden', 'true');
        keys.append(sep);
      }
      const cap = document.createElement('kbd');
      cap.className = 'dojo-keycap';
      cap.textContent = key;
      keys.append(cap);
    });
    const action = document.createElement('span');
    action.className = 'dojo-shortcuts-action';
    action.textContent = row.action;
    item.append(keys, action);
    list.append(item);
  }

  card.append(bar, list);
  el.append(card);

  let opened = false;
  let returnTo: HTMLElement | null = null;

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      // Keep focus inside the modal: Close is its only focusable control.
      e.preventDefault();
      closeButton.el.focus();
    }
  }

  // Click on the dimmed backdrop (not the card) closes too.
  el.addEventListener('pointerdown', (e) => {
    if (e.target === el) close();
  });
  el.addEventListener('keydown', onKeyDown);

  function open(): void {
    if (opened) return;
    opened = true;
    returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el.hidden = false;
    closeButton.el.focus();
  }

  function close(): void {
    if (!opened) return;
    opened = false;
    el.hidden = true;
    const target = returnTo;
    returnTo = null;
    if (target?.isConnected) target.focus();
  }

  return {
    el,
    open,
    close,
    toggle: () => (opened ? close() : open()),
    isOpen: () => opened,
  };
}
