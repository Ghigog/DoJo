import { describe, expect, it, vi } from 'vitest';
import { beatTickStep, createWaveform, overviewHeight, sectionsFit } from './waveform';

HTMLCanvasElement.prototype.getContext = () => null;

function pointer(type: string, clientX: number, pointerId = 1, clientY = 50) {
  return Object.assign(new MouseEvent(type, { clientX, clientY, button: 0, bubbles: true }), { pointerId });
}

function ready() {
  const onSeek = vi.fn();
  const w = createWaveform({ label: 'Deck A waveform', onSeek });
  document.body.append(w.el);
  w.el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 390, height: 100 }) as DOMRect;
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

  it('marks the playhead on a beat while paused, not while playing at tempo', () => {
    const { w } = ready();
    w.setBeats({ bpm: 120, offset: 0.1 }); // a beat every 0.5 s from 0.1 s
    w.setProgress(10.13); // 0.06 beats off
    expect(w.el.hasAttribute('data-on-beat')).toBe(true);
    w.setProgress(10.25); // 0.3 beats off
    expect(w.el.hasAttribute('data-on-beat')).toBe(false);
    w.setProgress(10.1);
    w.setPlaying(true);
    expect(w.el.hasAttribute('data-on-beat')).toBe(false);
    w.setZoomed(true); // scratching a playing deck
    expect(w.el.hasAttribute('data-on-beat')).toBe(true);
  });

  it('zooms in on the playhead while scratching, and a press seeks within the zoomed view', () => {
    // Reduced motion: the zoom is instant.
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') }));
    const { w, onSeek } = ready();
    w.setBeats({ bpm: 120, offset: 0 }); // zoomed: 2 beats (1 s) either side
    w.setProgress(90);
    w.setZoomed(true);
    expect(w.el.hasAttribute('data-zoomed')).toBe(true);
    w.el.dispatchEvent(pointer('pointerdown', 390)); // right edge: 1 s ahead
    expect(onSeek).toHaveBeenLastCalledWith(91);
    w.el.dispatchEvent(pointer('pointerup', 390));
    w.setZoomed(false);
    expect(w.el.hasAttribute('data-zoomed')).toBe(false);
    w.el.dispatchEvent(pointer('pointerdown', 195));
    expect(onSeek).toHaveBeenLastCalledWith(90);
    vi.unstubAllGlobals();
  });

  it('zooms to 16 beats while playing and back out to the whole track when paused', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') }));
    const { w, onSeek } = ready();
    w.setBeats({ bpm: 120, offset: 0 }); // playing: 8 beats (4 s) either side
    w.setProgress(90);
    expect(w.el.dataset.view).toBe('track');
    w.setPlaying(true);
    expect(w.el.dataset.view).toBe('play');
    expect(w.el.hasAttribute('data-zoomed')).toBe(true);
    w.el.dispatchEvent(pointer('pointerdown', 390)); // right edge of the zoomed view: 4 s ahead
    expect(onSeek).toHaveBeenLastCalledWith(94);
    w.el.dispatchEvent(pointer('pointerup', 390));
    w.setZoomed(true); // scratching while playing: closer still
    expect(w.el.dataset.view).toBe('scratch');
    w.setZoomed(false);
    expect(w.el.dataset.view).toBe('play');
    w.setPlaying(false);
    expect(w.el.dataset.view).toBe('track');
    expect(w.el.hasAttribute('data-zoomed')).toBe(false);
    vi.unstubAllGlobals();
  });

  it('seeks through the whole track from the overview strip while zoomed', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') }));
    const { w, onSeek } = ready();
    w.setBeats({ bpm: 120, offset: 0 });
    w.setProgress(90);
    w.setPlaying(true);
    w.el.dispatchEvent(pointer('pointerdown', 195, 1, 5)); // in the strip, half way: 90 s of 180
    expect(onSeek).toHaveBeenLastCalledWith(90);
    w.el.dispatchEvent(pointer('pointermove', 390, 1, 60)); // dragging stays on the whole track
    expect(onSeek).toHaveBeenLastCalledWith(180);
    vi.unstubAllGlobals();
  });

  it('exposes the state for the skeleton', () => {
    const { w } = ready();
    w.setState('loading');
    expect(w.el.dataset.state).toBe('loading');
    expect(w.el.querySelector('.waveform__skeleton')).not.toBeNull();
  });
});

describe('beatTickStep', () => {
  it('ticks every beat when there is room', () => {
    expect(beatTickStep(120, 10, 1000)).toBe(1); // 50 px a beat
  });
  it('thins out to every 4th or 16th beat on a whole-track overview', () => {
    expect(beatTickStep(128, 300, 1500)).toBe(4); // ~2.3 px a beat
    expect(beatTickStep(128, 300, 200)).toBe(16);
  });
  it('draws none without a grid', () => {
    expect(beatTickStep(0, 300, 600)).toBe(0);
  });
});

describe('overviewHeight', () => {
  it('slides the strip in with the zoom, slimmer on short waveforms', () => {
    expect(overviewHeight(100, 0)).toBe(0);
    expect(overviewHeight(100, 1)).toBe(14);
    expect(overviewHeight(100, 0.5)).toBe(7);
    expect(overviewHeight(40, 1)).toBe(10);
  });
});

describe('sectionsFit', () => {
  it('marks 8-bar sections when they sit at least 4 px apart', () => {
    expect(sectionsFit(124, 300, 600)).toBe(true); // ~31 px a section
    expect(sectionsFit(124, 120, 64)).toBe(true); // ~8 px, a phone's deck
    expect(sectionsFit(174, 600, 64)).toBe(false); // ~1 px: a red comb, left unmarked
    expect(sectionsFit(0, 300, 600)).toBe(false);
  });
});
