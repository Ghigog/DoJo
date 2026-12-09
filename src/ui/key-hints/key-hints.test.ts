import { describe, expect, it } from 'vitest';
import { createKeyHints, keyCap } from './key-hints';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
  };
}

describe('keyCap', () => {
  it('is a decorative key cap', () => {
    const cap = keyCap('U');
    expect(cap.tagName).toBe('KBD');
    expect(cap.textContent).toBe('U');
    expect(cap.getAttribute('aria-hidden')).toBe('true');
    expect(cap.classList.contains('dojo-key')).toBe(true);
  });

  it('marks corner and always-shown caps', () => {
    expect(keyCap('S', { corner: true }).classList.contains('is-corner')).toBe(true);
    expect(keyCap('←', { always: true }).classList.contains('is-always')).toBe(true);
  });
});

describe('createKeyHints', () => {
  it('is on by default and marks the root', () => {
    const root = document.createElement('div');
    const hints = createKeyHints(root, memoryStorage());
    expect(hints.isOn()).toBe(true);
    expect(root.dataset.keyHints).toBe('on');
  });

  it('toggles, tells listeners and remembers the choice', () => {
    const root = document.createElement('div');
    const storage = memoryStorage();
    const hints = createKeyHints(root, storage);
    const seen: boolean[] = [];
    hints.onChange((on) => seen.push(on));
    expect(hints.toggle()).toBe(false);
    expect(root.dataset.keyHints).toBe('off');
    expect(seen).toEqual([false]);
    expect(createKeyHints(document.createElement('div'), storage).isOn()).toBe(false);
  });

  it('works without storage', () => {
    const root = document.createElement('div');
    const hints = createKeyHints(root, null);
    hints.setOn(false);
    expect(root.dataset.keyHints).toBe('off');
  });
});
