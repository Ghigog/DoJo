import { describe, expect, it } from 'vitest';
import { trackFocusSource } from './focus-source';

describe('trackFocusSource', () => {
  it('turns focus rings on with Tab and off with a pointer press', () => {
    const stop = trackFocusSource();
    const html = document.documentElement;
    expect(html.dataset.focus).toBeUndefined();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(html.dataset.focus).toBeUndefined();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    expect(html.dataset.focus).toBe('keys');
    document.dispatchEvent(new Event('pointerdown'));
    expect(html.dataset.focus).toBeUndefined();
    stop();
  });
});
