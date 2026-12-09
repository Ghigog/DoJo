import { describe, expect, it, vi } from 'vitest';
import { createWaveform } from './waveform';

HTMLCanvasElement.prototype.getContext = () => null;

function pointer(type: string, clientX: number, pointerId = 1) {
  return Object.assign(new MouseEvent(type, { clientX, button: 0, bubbles: true }), { pointerId });
}

function ready() {
  const onSeek = vi.fn();
  const w = createWaveform({ label: 'Deck A waveform', onSeek });
  document.body.append(w.el);
  w.el.getBoundingClientRect = () => ({ left: 0, width: 390 }) as DOMRect;
  w.setPeaks(new Float32Array(100).fill(0.5), 180);
  w.setState('ready');
  return { w, onSeek };
}

describe('createWaveform', () => {
  it('is a slider labelled for assistive tech', () => {
    const { w } = ready();
    expect(w.el.getAttribute('role')).toBe('slider');
    expect(w.el.getAttribute('aria-label')).toBe('Deck A waveform');
  });

  it('seeks to the tapped position', () => {
    const { w, onSeek } = ready();
    w.el.dispatchEvent(pointer('pointerdown', 195));
    expect(onSeek).toHaveBeenCalledWith(90);
  });

  it('scrubs while dragging and stops on release', () => {
    const { w, onSeek } = ready();
    w.el.dispatchEvent(pointer('pointerdown', 0));
    expect(w.el.classList.contains('is-scrubbing')).toBe(true);
    w.el.dispatchEvent(pointer('pointermove', 130));
    w.el.dispatchEvent(pointer('pointermove', 500));
    expect(onSeek.mock.calls.map((c) => c[0])).toEqual([0, 60, 180]);
    w.el.dispatchEvent(pointer('pointerup', 500));
    expect(w.el.classList.contains('is-scrubbing')).toBe(false);
    w.el.dispatchEvent(pointer('pointermove', 195));
    expect(onSeek).toHaveBeenCalledTimes(3);
  });

  it('ignores hover moves without a press', () => {
    const { w, onSeek } = ready();
    w.el.dispatchEvent(pointer('pointermove', 195));
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('does not seek while loading or empty', () => {
    const { w, onSeek } = ready();
    w.setState('loading');
    w.el.dispatchEvent(pointer('pointerdown', 195));
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('seeks 5 s with arrow keys, clamped to the track', () => {
    const { w, onSeek } = ready();
    w.setProgress(2);
    w.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    expect(onSeek).toHaveBeenLastCalledWith(0);
    w.setProgress(100);
    w.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    expect(onSeek).toHaveBeenLastCalledWith(105);
  });

  it('exposes the state for the skeleton', () => {
    const { w } = ready();
    w.setState('loading');
    expect(w.el.dataset.state).toBe('loading');
    expect(w.el.querySelector('.waveform__skeleton')).not.toBeNull();
  });
});
