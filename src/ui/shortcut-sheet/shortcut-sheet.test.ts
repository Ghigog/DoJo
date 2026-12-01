import { afterEach, describe, expect, it } from 'vitest';
import { createShortcutSheet } from './shortcut-sheet';

const rows = Array.from({ length: 10 }, (_, i) => ({ keys: [`K${i}`, `J${i}`], action: `Action ${i}` }));

function mount() {
  const sheet = createShortcutSheet({ rows });
  document.body.append(sheet.el);
  return sheet;
}
const closeButton = (s: { el: HTMLElement }) =>
  [...s.el.querySelectorAll('button')].find((b) => b.textContent === 'Close')!;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('createShortcutSheet', () => {
  it('is closed until opened, then shows a modal dialog with every row and focus on Close', () => {
    const sheet = mount();
    expect(sheet.isOpen()).toBe(false);
    expect(sheet.el.hidden).toBe(true);
    sheet.open();
    expect(sheet.isOpen()).toBe(true);
    expect(sheet.el.hidden).toBe(false);
    const dialog = sheet.el.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.querySelectorAll('li')).toHaveLength(10);
    expect(dialog.querySelectorAll('kbd')).toHaveLength(20);
    expect(dialog.textContent).toContain('Shortcuts');
    expect(document.activeElement).toBe(closeButton(sheet));
  });

  it('closes on Esc and returns focus to where it was', () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
    const sheet = mount();
    sheet.open();
    closeButton(sheet).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(sheet.isOpen()).toBe(false);
    expect(sheet.el.hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  it('closes with the Close button and toggles', () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
    const sheet = mount();
    sheet.toggle();
    expect(sheet.isOpen()).toBe(true);
    closeButton(sheet).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(sheet.isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
    sheet.toggle();
    sheet.toggle();
    expect(sheet.isOpen()).toBe(false);
  });
});
