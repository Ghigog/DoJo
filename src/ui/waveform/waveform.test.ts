import { describe, expect, it, vi } from 'vitest';
import { createWaveform } from './waveform';

HTMLCanvasElement.prototype.getContext = () => null;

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
    w.el.dispatchEvent(new MouseEvent('click', { clientX: 195 }));
    expect(onSeek).toHaveBeenCalledWith(90);
  });

  it('does not seek while loading or empty', () => {
    const { w, onSeek } = ready();
    w.setState('loading');
    w.el.dispatchEvent(new MouseEvent('click', { clientX: 195 }));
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
