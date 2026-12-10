import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGlides, nextStop, type KeyControl } from './glide';

describe('nextStop', () => {
  const stops = [-1, 0, 1];
  it('finds the next stop each way, or null at the end', () => {
    expect(nextStop(stops, -0.5, 1)).toBe(0);
    expect(nextStop(stops, 0, 1)).toBe(1);
    expect(nextStop(stops, 0, -1)).toBe(-1);
    expect(nextStop(stops, 1, 1)).toBeNull();
    expect(nextStop(stops, -1, -1)).toBeNull();
  });
});

describe('createGlides', () => {
  let now = 0;
  let queue: FrameRequestCallback[] = [];
  const frame = (ms: number) => {
    now += ms;
    const run = queue;
    queue = [];
    run.forEach((cb) => cb(now));
  };
  const run = (ms: number) => { for (let t = 0; t < ms; t += 50) frame(50); };
  const knob = (start = 0): KeyControl & { v: number } => {
    const c = {
      min: -1, max: 1, stops: [-1, 0, 1], v: start,
      getValue: () => c.v,
      setValue: (v: number) => { c.v = Math.round(v * 100) / 100; },
      setHeld: vi.fn(),
      jump: (v: number) => { c.v = v; },
    };
    return c;
  };

  beforeEach(() => {
    now = 0; queue = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => queue.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => { queue = []; });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('drives several controls at once, each to its own stop', () => {
    const glides = createGlides();
    const a = knob(-1);
    const b = knob(0);
    glides.tap(a, 1, { taps: 5 }); // 1 s end to end
    glides.tap(b, -1);
    run(2000);
    expect(a.v).toBe(0);
    expect(b.v).toBeCloseTo(-0.25, 1);
    expect(glides.direction(a)).toBe(0);
    expect(glides.direction(b)).toBe(-1);
  });

  it('the opposite tap slows it to a stop; the next one heads for the next stop that way', () => {
    const glides = createGlides();
    const k = knob(0.5);
    glides.tap(k, 1, { taps: 2 });
    glides.tap(k, -1, { taps: 3 });
    expect(glides.direction(k)).toBe(0);
    expect(k.setHeld).toHaveBeenLastCalledWith(false);
    glides.tap(k, -1, { taps: 5 });
    run(2000);
    expect(k.v).toBe(0);
  });

  it('an end overrides the next stop', () => {
    const glides = createGlides();
    const k = knob(0);
    glides.tap(k, 1, { taps: 5, end: 0.6 });
    run(2000);
    expect(k.v).toBe(0.6);
  });

  it('does nothing at the end it is already at', () => {
    const glides = createGlides();
    const k = knob(1);
    expect(glides.tap(k, 1)).toBe(false);
    expect(glides.snap(k, 1)).toBe(false);
    expect(k.setHeld).not.toHaveBeenCalled();
  });
});
