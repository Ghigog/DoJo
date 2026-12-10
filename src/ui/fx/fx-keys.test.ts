import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFxKeys } from './fx-keys';
import { floatPlacement } from './fx-pad';

function pads() {
  const make = () => ({ hold: vi.fn(), follow: vi.fn(), release: vi.fn(), toggleBypass: vi.fn() });
  return { A: make(), B: make() };
}
const key = (type: 'keydown' | 'keyup', k: string, init: KeyboardEventInit = {}) =>
  window.dispatchEvent(new KeyboardEvent(type, { key: k, cancelable: true, ...init }));
const move = (x: number, y: number) => window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y }));

describe('createFxKeys', () => {
  let keys: ReturnType<typeof createFxKeys>;
  let p: ReturnType<typeof pads>;
  beforeEach(() => {
    vi.useFakeTimers();
    p = pads();
    keys = createFxKeys({ pads: p, keys: { A: 't', B: 'y' } });
    keys.install();
  });
  afterEach(() => {
    keys.destroy();
    vi.useRealTimers();
  });

  it('a quick tap toggles that deck’s Bypass and shows nothing', () => {
    key('keydown', 'y');
    vi.advanceTimersByTime(50);
    key('keyup', 'y');
    expect(p.B.toggleBypass).toHaveBeenCalledTimes(1);
    expect(p.B.hold).not.toHaveBeenCalled();
    expect(p.A.toggleBypass).not.toHaveBeenCalled();
  });

  it('holding shows the grid under the mouse, follows it, and lets go on key up', () => {
    move(300, 200);
    key('keydown', 't');
    vi.advanceTimersByTime(200);
    expect(p.A.hold).toHaveBeenCalledWith({ x: 300, y: 200 });
    move(320, 180);
    expect(p.A.follow).toHaveBeenLastCalledWith({ x: 320, y: 180 });
    key('keyup', 't');
    expect(p.A.release).toHaveBeenCalledTimes(1);
    expect(p.A.toggleBypass).not.toHaveBeenCalled();
  });

  it('moving the mouse right away counts as a hold, not a tap', () => {
    move(100, 100);
    key('keydown', 'T');
    move(130, 100);
    expect(p.A.hold).toHaveBeenCalled();
    key('keyup', 't');
    expect(p.A.toggleBypass).not.toHaveBeenCalled();
  });

  it('leaves modified keys and text fields alone', () => {
    key('keydown', 't', { metaKey: true });
    key('keyup', 't', { metaKey: true });
    const input = document.createElement('input');
    document.body.append(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 't', bubbles: true }));
    input.remove();
    expect(p.A.toggleBypass).not.toHaveBeenCalled();
    expect(p.A.hold).not.toHaveBeenCalled();
  });
});

describe('floatPlacement', () => {
  it('puts the puck under the pointer, inside the window', () => {
    expect(floatPlacement({ x: 500, y: 400 }, { x: 0.5, y: 0.5 }, { width: 1000, height: 800 }, 100)).toEqual({ left: 450, top: 350 });
    expect(floatPlacement({ x: 10, y: 10 }, { x: 0.9, y: 0.1 }, { width: 1000, height: 800 }, 100)).toEqual({ left: 0, top: 0 });
    expect(floatPlacement({ x: 995, y: 795 }, { x: 0, y: 1 }, { width: 1000, height: 800 }, 100)).toEqual({ left: 900, top: 700 });
  });
});
