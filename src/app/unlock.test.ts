import { describe, expect, it, vi } from 'vitest';
import { unlockOnFirstGesture } from './unlock';

describe('unlockOnFirstGesture', () => {
  it('unlocks once on the first pointerdown', () => {
    const unlock = vi.fn();
    unlockOnFirstGesture(document, unlock);
    document.dispatchEvent(new Event('pointerdown'));
    document.dispatchEvent(new Event('keydown'));
    expect(unlock).toHaveBeenCalledTimes(1);
  });

  it('unlocks on keydown too', () => {
    const unlock = vi.fn();
    unlockOnFirstGesture(document, unlock);
    document.dispatchEvent(new Event('keydown'));
    expect(unlock).toHaveBeenCalledTimes(1);
  });
});
