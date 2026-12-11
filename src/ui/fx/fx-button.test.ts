import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { createFxButton } from './fx-button';

const ptr = (el: HTMLElement, type: string, x: number, y: number) =>
  el.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }) as PointerEvent);

describe('createFxButton', () => {
  let pad: { hold: Mock<(p: { x: number; y: number }) => void>; follow: Mock<(p: { x: number; y: number }) => void>; release: Mock<() => void> };
  let onTap: Mock<() => void>;
  let button: ReturnType<typeof createFxButton>;
  beforeEach(() => {
    vi.useFakeTimers();
    pad = { hold: vi.fn<(p: { x: number; y: number }) => void>(), follow: vi.fn<(p: { x: number; y: number }) => void>(), release: vi.fn<() => void>() };
    onTap = vi.fn<() => void>();
    button = createFxButton({ deck: 'A', pad, onTap });
    document.body.append(button.el);
  });
  afterEach(() => {
    button.el.remove();
    vi.useRealTimers();
  });

  it('a quick tap opens the pad and throws nothing', () => {
    ptr(button.el, 'pointerdown', 10, 10);
    vi.advanceTimersByTime(50);
    ptr(button.el, 'pointerup', 10, 10);
    expect(onTap).toHaveBeenCalledOnce();
    expect(pad.hold).not.toHaveBeenCalled();
  });

  it('press and hold floats the grid, a slide moves the puck, lifting the finger stops it', () => {
    ptr(button.el, 'pointerdown', 10, 10);
    vi.advanceTimersByTime(300);
    expect(pad.hold).toHaveBeenCalledWith({ x: 10, y: 10 });
    expect(button.el.classList.contains('is-held')).toBe(true);
    ptr(button.el, 'pointermove', 40, 20);
    expect(pad.follow).toHaveBeenLastCalledWith({ x: 40, y: 20 });
    ptr(button.el, 'pointerup', 40, 20);
    expect(pad.release).toHaveBeenCalledOnce();
    expect(onTap).not.toHaveBeenCalled();
    expect(button.el.classList.contains('is-held')).toBe(false);
  });

  it('a slide straight away is a hold too', () => {
    ptr(button.el, 'pointerdown', 10, 10);
    ptr(button.el, 'pointermove', 30, 10);
    expect(pad.hold).toHaveBeenCalledOnce();
    ptr(button.el, 'pointerup', 30, 10);
    expect(pad.release).toHaveBeenCalledOnce();
  });

  it('shows whether the pad is open', () => {
    button.setOpen(true);
    expect(button.el.getAttribute('aria-expanded')).toBe('true');
  });
});
