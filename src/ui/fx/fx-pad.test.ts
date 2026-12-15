import { describe, expect, it } from 'vitest';
import type { DeckFx, FxState } from '../../audio/fx/fx';
import { createFxPad, NO_EFFECT_TEXT } from './fx-pad';

function fakeFx() {
  const state: FxState = { effect: null, x: 0.5, y: 0.5, wet: 1, bypass: false };
  const fx: DeckFx = {
    input: {} as AudioNode,
    select: (id) => void (state.effect = id),
    setXY: (x, y) => {
      state.x = Math.min(1, Math.max(0, x));
      state.y = Math.min(1, Math.max(0, y));
    },
    setWet: (w) => void (state.wet = w),
    setBypass: (b) => void (state.bypass = b),
    setBpm() {},
    getState: () => ({ ...state }),
  };
  return { fx, state };
}

describe('createFxPad', () => {
  it('shows six effect buttons with icons and asks for an effect first', () => {
    const { fx } = fakeFx();
    const pad = createFxPad({ deck: 'A', fx });
    const buttons = pad.el.querySelectorAll('.dojo-fx-effect');
    expect([...buttons].map((b) => b.textContent)).toEqual(['Filter', 'Echo', 'Delay', 'Reverb', 'Flanger', 'Phaser']);
    expect(pad.el.querySelectorAll('.dojo-fx-effect svg')).toHaveLength(6);
    expect(pad.el.querySelector('.dojo-fx-readout')!.textContent).toBe('');
    expect(pad.el.querySelector('.dojo-fx-pad')!.getAttribute('aria-valuetext')).toBe(NO_EFFECT_TEXT);
  });

  it('picks an effect, and a second press turns it off', () => {
    const { fx, state } = fakeFx();
    const pad = createFxPad({ deck: 'B', fx, getBpm: () => 120 });
    const echo = pad.el.querySelector<HTMLButtonElement>('[data-effect=echo]')!;
    echo.click();
    expect(state.effect).toBe('echo');
    expect(echo.getAttribute('aria-pressed')).toBe('true');
    expect(pad.el.querySelector('.dojo-fx-readout')!.textContent).toBe('Echo · 1/4 · 50%');
    expect(pad.el.querySelector('.dojo-fx-axis.is-x')!.textContent).toBe('Time →');
    echo.click();
    expect(state.effect).toBeNull();
    expect(echo.getAttribute('aria-pressed')).toBe('false');
  });

  it('moves with the arrow keys and back to the middle on double-click', () => {
    const { fx, state } = fakeFx();
    const pad = createFxPad({ deck: 'A', fx });
    const square = pad.el.querySelector<HTMLElement>('.dojo-fx-pad')!;
    square.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    square.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(state.x).toBeCloseTo(0.55);
    expect(state.y).toBeCloseTo(0.55);
    expect(parseFloat(square.querySelector<HTMLElement>('.dojo-fx-puck')!.style.left)).toBeCloseTo(55);
    square.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(state).toMatchObject({ x: 0.5, y: 0.5 });
  });

  it('toggles Bypass', () => {
    const { fx, state } = fakeFx();
    const pad = createFxPad({ deck: 'A', fx });
    const bypass = pad.el.querySelector<HTMLButtonElement>('.dojo-fx-bypass')!;
    pad.setBypass(true);
    expect(state.bypass).toBe(true);
    expect(bypass.getAttribute('aria-pressed')).toBe('true');
    expect(pad.el.hasAttribute('data-bypass')).toBe(true);
    pad.setBypass(false);
    expect(state.bypass).toBe(false);
    expect(bypass.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('FX throws', () => {
  it('holding the pad while bypassed plays the effect until let go', () => {
    const { fx, state } = fakeFx();
    const pad = createFxPad({ deck: 'A', fx });
    pad.select('echo');
    pad.setBypass(true);
    const square = pad.el.querySelector<HTMLElement>('.dojo-fx-pad')!;
    square.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, bubbles: true }));
    expect(state.bypass).toBe(false);
    expect(pad.el.querySelector('.dojo-fx-bypass')!.getAttribute('aria-pressed')).toBe('true');
    square.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true }));
    expect(state.bypass).toBe(true);
  });

  it('a held key shows the floating grid, moves the puck and turns the effect off on release', () => {
    const { fx, state } = fakeFx();
    const pad = createFxPad({ deck: 'B', fx });
    pad.select('filter');
    expect(state.bypass).toBe(false);
    pad.hold({ x: 400, y: 300 });
    const float = document.querySelector<HTMLElement>('.dojo-fx-float[data-deck=B]')!;
    expect(float.hidden).toBe(false);
    expect(state.bypass).toBe(false);
    expect(float.textContent).toContain('Filter');
    pad.follow({ x: 400 + 18, y: 300 });
    expect(state.x).toBeCloseTo(0.6);
    pad.release();
    expect(float.hidden).toBe(true);
    expect(state.bypass).toBe(true);
    expect(pad.el.querySelector('.dojo-fx-bypass')!.getAttribute('aria-pressed')).toBe('true');
    pad.toggleBypass();
    expect(state.bypass).toBe(false);
  });

  it('a hold always starts with the puck in the middle, even at the window edge', () => {
    const { fx, state } = fakeFx();
    const pad = createFxPad({ deck: 'A', fx });
    pad.select('filter');
    pad.moveTo(0.9, 0.1);
    pad.hold({ x: 5, y: 5 });
    expect(state.x).toBeCloseTo(0.5);
    expect(state.y).toBeCloseTo(0.5);
    const float = document.querySelector<HTMLElement>('.dojo-fx-float[data-deck=A]')!;
    expect(float.style.left).toBe('0px');
    // The grid is kept inside the window, so the puck moves by the pointer's travel from there.
    pad.follow({ x: 5 + 18, y: 5 - 36 });
    expect(state.x).toBeCloseTo(0.6);
    expect(state.y).toBeCloseTo(0.7);
    pad.release();
  });

  it('a hold with no effect on plays the first one (Filter), and later the one used last', () => {
    const { fx, state } = fakeFx();
    const pad = createFxPad({ deck: 'A', fx });
    pad.hold({ x: 100, y: 100 });
    expect(state.effect).toBe('filter');
    expect(state.bypass).toBe(false);
    pad.release();
    const echo = pad.el.querySelector<HTMLButtonElement>('[data-effect=echo]')!;
    echo.click();
    echo.click(); // turned off again
    expect(state.effect).toBe(null);
    pad.hold({ x: 100, y: 100 });
    expect(state.effect).toBe('echo');
    pad.release();
    expect(state.bypass).toBe(true);
  });

  it('pressing the pad with no effect on plays Filter, then the one used last, until let go', () => {
    const { fx, state } = fakeFx();
    const pad = createFxPad({ deck: 'A', fx });
    const square = pad.el.querySelector<HTMLElement>('.dojo-fx-pad')!;
    const press = () => square.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, bubbles: true }));
    const letGo = () => square.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, bubbles: true }));
    press();
    expect(state.effect).toBe('filter');
    expect(state.bypass).toBe(false);
    letGo();
    expect(state.effect).toBeNull();
    expect(state.bypass).toBe(false);
    const flanger = pad.el.querySelector<HTMLButtonElement>('[data-effect=flanger]')!;
    flanger.click();
    flanger.click(); // off again
    press();
    expect(state.effect).toBe('flanger');
    letGo();
    expect(state.effect).toBeNull();
    // An effect already on stays on after a press.
    pad.select('echo');
    press();
    letGo();
    expect(state.effect).toBe('echo');
  });
});
