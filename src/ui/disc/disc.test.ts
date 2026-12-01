import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDisc } from './disc';

function setup() {
  const onScratch = vi.fn();
  const onScratchEnd = vi.fn();
  const disc = createDisc({ label: 'Deck A record', onScratch, onScratchEnd });
  document.body.append(disc.el);
  const wheel = (deltaY: number, deltaX = 0) => {
    const e = new WheelEvent('wheel', { deltaY, deltaX, cancelable: true, bubbles: true });
    disc.el.dispatchEvent(e);
    return e;
  };
  return { disc, onScratch, onScratchEnd, wheel };
}

describe('disc', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('turns half a revolution when position advances 0.9s', () => {
    const { disc } = setup();
    disc.setPosition(0.9);
    const record = disc.el.querySelector<HTMLElement>('.dojo-disc-record')!;
    expect(record.style.getPropertyValue('--disc-angle')).toBe('180deg');
  });

  it('scratches +0.15s per notch down, ends once after idle, and stops page scroll', () => {
    const { disc, onScratch, onScratchEnd, wheel } = setup();
    disc.setDisabled(false);
    const e = wheel(100);
    expect(e.defaultPrevented).toBe(true);
    expect(onScratch).toHaveBeenCalledTimes(1);
    expect(onScratch.mock.calls[0][0]).toBeCloseTo(0.15);
    expect(disc.el.classList.contains('is-dragging')).toBe(true);
    vi.advanceTimersByTime(150);
    expect(onScratchEnd).toHaveBeenCalledTimes(1);
    expect(disc.el.classList.contains('is-dragging')).toBe(false);
  });

  it('scrolls up backward and right forward', () => {
    const { disc, onScratch, wheel } = setup();
    disc.setDisabled(false);
    wheel(-100);
    wheel(0, 100);
    expect(onScratch.mock.calls[0][0]).toBeCloseTo(-0.15);
    expect(onScratch.mock.calls[1][0]).toBeCloseTo(0.15);
  });

  it('ignores the wheel while disabled but still blocks page scroll', () => {
    const { disc, onScratch, onScratchEnd, wheel } = setup();
    expect(disc.el.classList.contains('is-disabled')).toBe(true);
    wheel(100);
    vi.advanceTimersByTime(300);
    expect(onScratch).not.toHaveBeenCalled();
    expect(onScratchEnd).not.toHaveBeenCalled();
  });
});
