import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createButton, createKnob, createSlider } from './index';
import { initUiSounds, isUiSoundsMuted, playBlip, setUiSoundsMuted } from '../ui-sounds';

const knobOptions = (onInput = vi.fn()) => ({
  label: 'Low', min: 0, max: 100, step: 5, value: 50, defaultValue: 20, tool: 'eq-low' as const,
  format: (v: number) => `${v}%`, onInput,
});
const key = (el: HTMLElement, k: string) =>
  el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

beforeEach(() => {
  localStorage.clear();
  initUiSounds(() => null);
});

describe('knob', () => {
  it('exposes slider semantics and steps with the keyboard', () => {
    const onInput = vi.fn();
    const { el } = createKnob(knobOptions(onInput));
    expect(el.getAttribute('role')).toBe('slider');
    expect(el.getAttribute('aria-valuetext')).toBe('50%');
    key(el, 'ArrowUp');
    expect(onInput).toHaveBeenLastCalledWith(55);
    key(el, 'ArrowDown');
    key(el, 'ArrowDown');
    expect(onInput).toHaveBeenLastCalledWith(45);
    key(el, 'PageUp');
    expect(el.getAttribute('aria-valuenow')).toBe('55');
    key(el, 'Home');
    expect(el.getAttribute('aria-valuenow')).toBe('0');
    key(el, 'End');
    expect(el.getAttribute('aria-valuetext')).toBe('100%');
  });

  it('marks min and max with stop dashes only when asked', () => {
    expect(createKnob(knobOptions()).el.querySelectorAll('.dojo-knob-stop')).toHaveLength(0);
    const { el } = createKnob({ ...knobOptions(), stops: true });
    const ends = [...el.querySelectorAll<HTMLElement>('.dojo-knob-stop')].map((s) => s.dataset.end).sort();
    expect(ends).toEqual(['max', 'min']);
  });

  it('returns to defaultValue on double-click', () => {
    const onInput = vi.fn();
    const knob = createKnob(knobOptions(onInput));
    knob.el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(knob.getValue()).toBe(20);
    expect(onInput).toHaveBeenLastCalledWith(20);
  });

  it('ignores keys while disabled', () => {
    const onInput = vi.fn();
    const knob = createKnob(knobOptions(onInput));
    knob.setDisabled(true);
    key(knob.el, 'ArrowUp');
    expect(onInput).not.toHaveBeenCalled();
  });
});

describe('slider', () => {
  const make = (onInput = vi.fn()) =>
    createSlider({ ...knobOptions(onInput), orientation: 'vertical', tool: 'volume' });

  it('reports snapped values from the native range input', () => {
    const onInput = vi.fn();
    const slider = make(onInput);
    const input = slider.el.querySelector('input')!;
    input.value = '75';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(onInput).toHaveBeenCalledWith(75);
    expect(input.getAttribute('aria-valuetext')).toBe('75%');
  });

  it('returns to defaultValue on double-click', () => {
    const onInput = vi.fn();
    const slider = make(onInput);
    slider.el.querySelector('input')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(slider.getValue()).toBe(20);
    expect(onInput).toHaveBeenCalledWith(20);
  });
});

describe('button', () => {
  it('does not take focus from a mouse click, so Space stays a shortcut', () => {
    const { el } = createButton({ label: 'Play', tool: 'cue', onPress() {} });
    const e = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it('presses and releases from Space, and labels icon-only buttons', () => {
    const onPress = vi.fn();
    const onRelease = vi.fn();
    const { el } = createButton({ label: 'Cue', icon: '●', tool: 'cue', onPress, onRelease });
    expect(el.getAttribute('aria-label')).toBe('Cue');
    key(el, ' ');
    key(el, ' ');
    expect(onPress).toHaveBeenCalledTimes(1);
    el.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
    expect(onRelease).toHaveBeenCalledTimes(1);
  });

  it('blips on press unless muted', () => {
    const osc = { type: '', frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    const gainNode = { gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() };
    osc.connect.mockReturnValue(gainNode);
    const ctx = { state: 'running', currentTime: 0, destination: {}, createOscillator: () => osc, createGain: () => gainNode };
    initUiSounds(() => ctx as unknown as AudioContext);
    setUiSoundsMuted(false);
    const { el } = createButton({ label: 'Go', tool: 'tempo', onPress() {} });
    el.dispatchEvent(new MouseEvent('pointerdown'));
    expect(osc.start).toHaveBeenCalledTimes(1);
    expect(gainNode.connect).toHaveBeenCalledWith(ctx.destination);
    el.dispatchEvent(new Event('pointerup'));
    setUiSoundsMuted(true);
    el.dispatchEvent(new MouseEvent('pointerdown'));
    expect(osc.start).toHaveBeenCalledTimes(1);
  });
});

describe('ui sounds mute', () => {
  it('persists in localStorage', () => {
    expect(isUiSoundsMuted()).toBe(true);
    setUiSoundsMuted(false);
    expect(isUiSoundsMuted()).toBe(false);
    expect(localStorage.getItem('dojo.ui-sounds-muted')).toBe('0');
    setUiSoundsMuted(true);
    expect(isUiSoundsMuted()).toBe(true);
    expect(localStorage.getItem('dojo.ui-sounds-muted')).toBe('1');
    expect(() => playBlip('press')).not.toThrow();
  });

  it('is silent on a fresh browser: no oscillator, onPress still fires', () => {
    const createOscillator = vi.fn();
    initUiSounds(() => ({ state: 'running', createOscillator }) as unknown as AudioContext);
    const onPress = vi.fn();
    const { el } = createButton({ label: 'Go', tool: 'tempo', onPress });
    el.dispatchEvent(new MouseEvent('pointerdown'));
    expect(createOscillator).not.toHaveBeenCalled();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

const wheel = (el: HTMLElement, deltaY: number, init: WheelEventInit = {}) => {
  const e = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(e);
  return e;
};

describe('wheel', () => {
  const opts = (onInput = vi.fn()) => ({
    label: 'W', min: -1, max: 1, step: 0.02, wheelStep: 0.1, value: 0, defaultValue: 0,
    tool: 'volume' as const, onInput,
  });

  it('turns a knob one wheelStep per notch and prevents page scroll', () => {
    const onInput = vi.fn();
    const knob = createKnob(opts(onInput));
    const e = wheel(knob.el, -40);
    expect(e.defaultPrevented).toBe(true);
    expect(knob.getValue()).toBe(0.1);
    expect(onInput).toHaveBeenCalledTimes(1);
  });

  it('uses step with Shift held', () => {
    const knob = createKnob(opts());
    wheel(knob.el, 40, { shiftKey: true });
    expect(knob.getValue()).toBe(-0.02);
  });

  it('moves a slider exactly one wheelStep when trackpad deltas add up', () => {
    const onInput = vi.fn();
    const slider = createSlider({ ...opts(onInput), orientation: 'horizontal' });
    for (let i = 0; i < 4; i++) wheel(slider.el, -10);
    expect(slider.getValue()).toBe(0.1);
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(onInput).toHaveBeenCalledWith(0.1);
  });

  it('does not call onInput when clamped, and ignores disabled controls', () => {
    const onInput = vi.fn();
    const knob = createKnob({ ...opts(onInput), value: 1 });
    wheel(knob.el, -100);
    expect(onInput).not.toHaveBeenCalled();
    knob.setDisabled(true);
    const e = wheel(knob.el, 100);
    expect(e.defaultPrevented).toBe(false);
    expect(knob.getValue()).toBe(1);
  });

  it('follows an inverted-from-device flag: positive deltaY raises', () => {
    const knob = createKnob(opts());
    const slider = createSlider({ ...opts(), orientation: 'vertical' });
    for (const c of [knob, slider]) {
      const e = new WheelEvent('wheel', { deltaY: 40, bubbles: true, cancelable: true });
      Object.defineProperty(e, 'webkitDirectionInvertedFromDevice', { value: true });
      c.el.dispatchEvent(e);
      expect(c.getValue()).toBe(0.1);
    }
  });

  it('moves a horizontal slider right on a sideways swipe right, not a vertical one', () => {
    const horizontal = createSlider({ ...opts(), orientation: 'horizontal' });
    wheel(horizontal.el, 0, { deltaX: 40 });
    expect(horizontal.getValue()).toBe(0.1);
    wheel(horizontal.el, 0, { deltaX: -80 });
    expect(horizontal.getValue()).toBe(-0.1);
    const vertical = createSlider({ ...opts(), orientation: 'vertical' });
    wheel(vertical.el, 0, { deltaX: 40 });
    expect(vertical.getValue()).toBe(0);
  });

  it('knob arrow keys move by wheelStep', () => {
    const knob = createKnob(opts());
    key(knob.el, 'ArrowUp');
    expect(knob.getValue()).toBe(0.1);
  });
});

describe('programmatic press and held', () => {
  it('setHeld toggles is-dragging on knob and slider', () => {
    const knob = createKnob(knobOptions());
    const slider = createSlider({ ...knobOptions(), orientation: 'vertical' });
    for (const c of [knob, slider]) {
      c.setHeld(true);
      expect(c.el.classList.contains('is-dragging')).toBe(true);
      c.setHeld(false);
      expect(c.el.classList.contains('is-dragging')).toBe(false);
    }
  });

  it('button press()/release() mirror a pointer press', () => {
    const onPress = vi.fn();
    const onRelease = vi.fn();
    const b = createButton({ label: 'Cue', tool: 'cue', onPress, onRelease });
    b.press();
    b.press();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(b.el.classList.contains('is-pressed')).toBe(true);
    b.release();
    b.release();
    expect(onRelease).toHaveBeenCalledTimes(1);
    expect(b.el.classList.contains('is-pressed')).toBe(false);
  });

  it('press() is a no-op when disabled', () => {
    const onPress = vi.fn();
    const b = createButton({ label: 'Cue', tool: 'cue', onPress });
    b.setDisabled(true);
    b.press();
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('wheel value bubble', () => {
  const opts = (onInput = vi.fn()) => ({
    label: 'B', min: -1, max: 1, step: 0.02, wheelStep: 0.1, value: 0, defaultValue: 0,
    tool: 'volume' as const, onInput,
  });
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('adds is-wheeling to a knob and a slider, then removes it after the timeout', () => {
    const knob = createKnob(opts());
    const slider = createSlider({ ...opts(), orientation: 'horizontal' });
    for (const c of [knob, slider]) {
      wheel(c.el, -40);
      expect(c.el.classList.contains('is-wheeling')).toBe(true);
      expect(c.el.classList.contains('is-dragging')).toBe(false);
      vi.advanceTimersByTime(800);
      expect(c.el.classList.contains('is-wheeling')).toBe(false);
    }
  });

  it('keeps the class while wheeling continues within the timeout', () => {
    const knob = createKnob(opts());
    wheel(knob.el, -40);
    vi.advanceTimersByTime(500);
    wheel(knob.el, -40);
    vi.advanceTimersByTime(500);
    expect(knob.el.classList.contains('is-wheeling')).toBe(true);
    vi.advanceTimersByTime(300);
    expect(knob.el.classList.contains('is-wheeling')).toBe(false);
  });

  it('does not add the class to a disabled control', () => {
    const knob = createKnob(opts());
    knob.setDisabled(true);
    wheel(knob.el, -40);
    expect(knob.el.classList.contains('is-wheeling')).toBe(false);
  });
});

describe('knob right-click reset', () => {
  const make = (value: number, onInput = vi.fn()) =>
    createKnob({
      label: 'K', min: -1, max: 1, step: 0.02, value, defaultValue: 0, tool: 'eq-low', onInput,
    });
  const menu = (el: HTMLElement) => {
    const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    return e;
  };

  it('resets an off-default knob once and cancels the menu', () => {
    const onInput = vi.fn();
    const knob = make(0.5, onInput);
    const e = menu(knob.el);
    expect(e.defaultPrevented).toBe(true);
    expect(knob.getValue()).toBe(0);
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(onInput).toHaveBeenCalledWith(0);
  });

  it('does nothing at the default but still cancels the menu', () => {
    const onInput = vi.fn();
    const knob = make(0, onInput);
    expect(menu(knob.el).defaultPrevented).toBe(true);
    expect(onInput).not.toHaveBeenCalled();
  });

  it('does nothing and keeps the native menu when disabled', () => {
    const onInput = vi.fn();
    const knob = make(0.5, onInput);
    knob.setDisabled(true);
    expect(menu(knob.el).defaultPrevented).toBe(false);
    expect(knob.getValue()).toBe(0.5);
    expect(onInput).not.toHaveBeenCalled();
  });
});

describe('slider right-click reset', () => {
  const make = (value: number, onInput = vi.fn()) =>
    createSlider({ ...knobOptions(onInput), value, orientation: 'vertical', tool: 'volume' });
  const menu = (el: HTMLElement) => {
    const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    return e;
  };
  const press = (el: HTMLElement, pointerType: string) => {
    const e = new Event('pointerdown', { bubbles: true });
    Object.defineProperty(e, 'pointerType', { value: pointerType });
    el.dispatchEvent(e);
  };

  it('resets an off-default slider once and cancels the menu', () => {
    const onInput = vi.fn();
    const slider = make(60, onInput);
    expect(menu(slider.el).defaultPrevented).toBe(true);
    expect(slider.getValue()).toBe(20);
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(onInput).toHaveBeenCalledWith(20);
  });

  it('does nothing at the default but still cancels the menu', () => {
    const onInput = vi.fn();
    const slider = make(20, onInput);
    expect(menu(slider.el).defaultPrevented).toBe(true);
    expect(onInput).not.toHaveBeenCalled();
  });

  it('does nothing and keeps the native menu when disabled', () => {
    const onInput = vi.fn();
    const slider = make(60, onInput);
    slider.setDisabled(true);
    expect(menu(slider.el).defaultPrevented).toBe(false);
    expect(slider.getValue()).toBe(60);
    expect(onInput).not.toHaveBeenCalled();
  });

  it('cancels the menu but does not reset after a touch press', () => {
    const onInput = vi.fn();
    const slider = make(60, onInput);
    press(slider.el.querySelector('input')!, 'touch');
    expect(menu(slider.el).defaultPrevented).toBe(true);
    expect(slider.getValue()).toBe(60);
    expect(onInput).not.toHaveBeenCalled();
  });

  it('does not reset a knob after a touch press either', () => {
    const onInput = vi.fn();
    const knob = createKnob({ ...knobOptions(onInput), value: 60 });
    press(knob.el, 'touch');
    expect(menu(knob.el).defaultPrevented).toBe(true);
    expect(knob.getValue()).toBe(60);
    expect(onInput).not.toHaveBeenCalled();
  });
});
