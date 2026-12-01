import { beforeEach, describe, expect, it, vi } from 'vitest';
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
    expect(isUiSoundsMuted()).toBe(false);
    setUiSoundsMuted(true);
    expect(isUiSoundsMuted()).toBe(true);
    expect(localStorage.getItem('dojo.ui-sounds-muted')).toBe('1');
    setUiSoundsMuted(false);
    expect(isUiSoundsMuted()).toBe(false);
    expect(() => playBlip('press')).not.toThrow();
  });
});
