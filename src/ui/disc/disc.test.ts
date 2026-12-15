import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDisc } from './disc';

/** Seconds of track for a trackpad step of `px` pixels down (1 notch = 100 px = 0.15 s). */
const secondsFor = (px: number) => (px / 100) * 0.15;

function setup() {
  const onScratch = vi.fn();
  const onScratchEnd = vi.fn();
  const onPush = vi.fn();
  const onPushEnd = vi.fn();
  const disc = createDisc({ label: 'Deck A record', onScratch, onScratchEnd, onPush, onPushEnd });
  document.body.append(disc.el);
  const wheel = (deltaY: number, deltaX = 0) => {
    const e = new WheelEvent('wheel', { deltaY, deltaX, cancelable: true, bubbles: true });
    disc.el.dispatchEvent(e);
    return e;
  };
  return { disc, onScratch, onScratchEnd, onPush, onPushEnd, wheel };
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

  it('passes trackpad pixels on as they come, with no notch steps', () => {
    const { disc, onScratch, wheel } = setup();
    disc.setDisabled(false);
    wheel(7);
    wheel(3);
    expect(onScratch).toHaveBeenCalledTimes(2);
    expect(onScratch.mock.calls[0][0]).toBeCloseTo(0.0105);
    expect(onScratch.mock.calls[1][0]).toBeCloseTo(0.0045);
  });

  it('lets go once the trackpad is clearly coasting, as of when the coast began, and ignores the coast', () => {
    const { disc, onScratch, onScratchEnd, wheel } = setup();
    disc.setDisabled(false);
    // A flick and the long run-down macOS sends after the fingers lift.
    for (const d of [10, 14, 18, 16, 13, 10, 9, 8, 7, 6, 5, 4, 4, 3, 3, 2, 2, 1, 1]) {
      wheel(d);
      vi.advanceTimersByTime(16);
    }
    expect(onScratchEnd).toHaveBeenCalledTimes(1);
    // Let go 7 steps of 16 ms after the coast was spotted (at the 10).
    expect(onScratchEnd.mock.calls[0][0]).toBeCloseTo(0.112);
    expect(onScratch).toHaveBeenCalledTimes(5); // up to the peak and the first slowdowns
    expect(disc.el.classList.contains('is-dragging')).toBe(false);
  });

  it('plays the last small moves and lets go once fingers slow to a stop', () => {
    const { disc, onScratch, onScratchEnd, wheel } = setup();
    disc.setDisabled(false);
    for (const d of [10, 14, 18, 16, 13, 10, 6, 3]) {
      wheel(d);
      vi.advanceTimersByTime(16);
    }
    expect(onScratch).toHaveBeenCalledTimes(5); // the slowdown held back while unclear
    vi.advanceTimersByTime(150);
    expect(onScratch).toHaveBeenCalledTimes(6);
    expect(onScratch.mock.calls[5][0]).toBeCloseTo(secondsFor(10 + 6 + 3));
    expect(onScratchEnd).toHaveBeenCalledTimes(1);
    expect(onScratchEnd.mock.calls[0][0]).toBeUndefined(); // as of now: the fingers were on it
  });

  it('never takes a slow creep for a coast', () => {
    const { disc, onScratch, onScratchEnd, wheel } = setup();
    disc.setDisabled(false);
    for (const d of [3, 3, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1]) {
      wheel(d);
      vi.advanceTimersByTime(16);
    }
    expect(onScratch).toHaveBeenCalledTimes(12);
    expect(onScratchEnd).not.toHaveBeenCalled();
  });

  it('carries on scratching when the fingers push again after slowing', () => {
    const { disc, onScratch, onScratchEnd, wheel } = setup();
    disc.setDisabled(false);
    for (const d of [10, 14, 18, 16, 13, 10, 6, 12, 15]) {
      wheel(d);
      vi.advanceTimersByTime(16);
    }
    expect(onScratchEnd).not.toHaveBeenCalled();
    // The held-back 10 + 6 come out together, then the 12 and the 15.
    expect(onScratch.mock.calls.slice(5).map((c) => c[0])).toEqual([secondsFor(16), secondsFor(12), secondsFor(15)].map((v) => expect.closeTo(v)));
  });

  it('lets a trackpad scratch go once the steps stop (browsers send nothing for resting fingers)', () => {
    const { disc, onScratchEnd, wheel } = setup();
    disc.setDisabled(false);
    for (let i = 0; i < 10; i++) {
      wheel(5);
      vi.advanceTimersByTime(16);
    }
    vi.advanceTimersByTime(60); // a back-and-forth scratch pauses about this long
    wheel(-5);
    vi.advanceTimersByTime(140);
    expect(onScratchEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10);
    expect(onScratchEnd).toHaveBeenCalledTimes(1);
    expect(disc.el.classList.contains('is-dragging')).toBe(false);
  });

  it('lets a mouse wheel go a few notches after it stops', () => {
    const { disc, onScratchEnd, wheel } = setup();
    disc.setDisabled(false);
    for (let i = 0; i < 4; i++) {
      wheel(100);
      vi.advanceTimersByTime(40);
    }
    expect(onScratchEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(120);
    expect(onScratchEnd).toHaveBeenCalledTimes(1);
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

  describe('drag', () => {
    // A 200px disc at the origin: centre (100, 100).
    const pointer = (disc: ReturnType<typeof setup>['disc'], type: string, x: number, y: number) => {
      const e = new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, button: 0, bubbles: true, cancelable: true });
      disc.el.dispatchEvent(e);
      return e;
    };
    const place = (disc: ReturnType<typeof setup>['disc']) => {
      disc.el.getBoundingClientRect = () => new DOMRect(0, 0, 200, 200);
    };

    it('turns forward a quarter revolution (0.45s) dragged clockwise, and ends on release', () => {
      const { disc, onScratch, onScratchEnd } = setup();
      place(disc);
      disc.setDisabled(false);
      expect(pointer(disc, 'pointerdown', 200, 100).defaultPrevented).toBe(true); // 3 o'clock
      expect(disc.el.classList.contains('is-dragging')).toBe(true);
      pointer(disc, 'pointermove', 171, 171); // half-way round
      pointer(disc, 'pointermove', 100, 200); // 6 o'clock
      expect(onScratch.mock.calls[0][0]).toBe(0); // the press grabs the record
      const total = onScratch.mock.calls.reduce((sum, [d]) => sum + d, 0);
      expect(total).toBeCloseTo(0.45);
      expect(onScratchEnd).not.toHaveBeenCalled();
      vi.advanceTimersByTime(300); // holding still does not end it
      expect(onScratchEnd).not.toHaveBeenCalled();
      pointer(disc, 'pointerup', 100, 200);
      expect(onScratchEnd).toHaveBeenCalledTimes(1);
      expect(disc.el.classList.contains('is-dragging')).toBe(false);
    });

    it('turns backward counter-clockwise, across the 180 degree seam', () => {
      const { disc, onScratch } = setup();
      place(disc);
      disc.setDisabled(false);
      pointer(disc, 'pointerdown', 0, 101); // just below 9 o'clock
      pointer(disc, 'pointermove', 0, 99); // just above it: clockwise, tiny
      pointer(disc, 'pointermove', 0, 101); // back: counter-clockwise, tiny
      const moves = onScratch.mock.calls.slice(1); // after the grab
      expect(moves[0][0]).toBeGreaterThan(0);
      expect(moves[0][0]).toBeLessThan(0.02);
      expect(moves[1][0]).toBeLessThan(0);
    });

    it('ignores the spindle and a disabled disc', () => {
      const { disc, onScratch } = setup();
      place(disc);
      pointer(disc, 'pointerdown', 200, 100);
      expect(disc.el.classList.contains('is-dragging')).toBe(false);
      disc.setDisabled(false);
      pointer(disc, 'pointerdown', 200, 100);
      expect(onScratch.mock.calls).toEqual([[0]]); // the grab
      pointer(disc, 'pointermove', 101, 101); // on the spindle
      expect(onScratch.mock.calls).toEqual([[0]]);
    });

    it('takes a trackpad hold over by hand without letting go', () => {
      const { disc, onScratchEnd, wheel } = setup();
      place(disc);
      disc.setDisabled(false);
      wheel(5);
      pointer(disc, 'pointerdown', 200, 100);
      pointer(disc, 'pointermove', 171, 171);
      expect(onScratchEnd).not.toHaveBeenCalled();
      pointer(disc, 'pointerup', 171, 171);
      expect(onScratchEnd).toHaveBeenCalledTimes(1);
    });

    it('holds the record still from the press, however long, until the press lets go', () => {
      const { disc, onScratch, onScratchEnd } = setup();
      place(disc);
      disc.setDisabled(false);
      pointer(disc, 'pointerdown', 200, 100);
      expect(onScratch.mock.calls).toEqual([[0]]);
      vi.advanceTimersByTime(5000);
      expect(onScratchEnd).not.toHaveBeenCalled();
      pointer(disc, 'pointerup', 200, 100);
      expect(onScratchEnd).toHaveBeenCalledTimes(1);
    });

    it('lets go when the deck disables mid-drag', () => {
      const { disc, onScratchEnd } = setup();
      place(disc);
      disc.setDisabled(false);
      pointer(disc, 'pointerdown', 200, 100);
      disc.setDisabled(true);
      expect(onScratchEnd).toHaveBeenCalledTimes(1);
      expect(disc.el.classList.contains('is-dragging')).toBe(false);
    });
  });

  describe('on a playing record', () => {
    it('two-finger scroll pushes it instead of grabbing it, and ends the push once the steps stop', () => {
      const { disc, onScratch, onPush, onPushEnd, wheel } = setup();
      disc.setDisabled(false);
      disc.setPlaying(true);
      wheel(7);
      wheel(-3);
      expect(onScratch).not.toHaveBeenCalled();
      expect(onPush.mock.calls.map((c) => c[0])).toEqual([expect.closeTo(secondsFor(7)), expect.closeTo(secondsFor(-3))]);
      expect(disc.el.classList.contains('is-pushing')).toBe(true);
      vi.advanceTimersByTime(149);
      expect(onPushEnd).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(onPushEnd).toHaveBeenCalledTimes(1);
      expect(disc.el.classList.contains('is-pushing')).toBe(false);
    });

    it('lets part of the coast after the fingers lift slide it on', () => {
      const { disc, onPush, wheel } = setup();
      disc.setDisabled(false);
      disc.setPlaying(true);
      for (const px of [20, 30, 30, 24, 18, 13, 9]) {
        wheel(px);
        vi.advanceTimersByTime(16);
      }
      const pushed = onPush.mock.calls.reduce((sum, c) => sum + c[0], 0);
      const full = secondsFor(20 + 30 + 30 + 24 + 18 + 13 + 9);
      expect(pushed).toBeLessThan(full);
      expect(pushed).toBeGreaterThan(secondsFor(20 + 30 + 30));
    });

    it('a mouse wheel notch still scratches it', () => {
      const { disc, onScratch, onPush, wheel } = setup();
      disc.setDisabled(false);
      disc.setPlaying(true);
      wheel(100);
      expect(onPush).not.toHaveBeenCalled();
      expect(onScratch).toHaveBeenCalledTimes(1);
    });

    it('a press mid-push takes hold of the record, with no push end', () => {
      const { disc, onScratch, onPushEnd, wheel } = setup();
      disc.setDisabled(false);
      disc.setPlaying(true);
      wheel(5);
      disc.el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, bubbles: true, cancelable: true }));
      expect(onScratch).toHaveBeenCalledWith(0);
      vi.advanceTimersByTime(500);
      expect(onPushEnd).not.toHaveBeenCalled();
    });
  });
});

describe('disc swap', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  const look = { vinyl: '--color-tool-eq', label: '--color-card' };

  it('just takes the colours where there is nothing to see', () => {
    const { disc } = setup();
    disc.swap(look);
    expect(disc.el.style.getPropertyValue('--disc-vinyl')).toBe('var(--color-tool-eq)');
    expect(disc.el.style.getPropertyValue('--disc-label')).toBe('var(--color-card)');
    expect(document.querySelectorAll('.is-flying')).toHaveLength(0);
  });

  it('marks light vinyls', () => {
    const { disc } = setup();
    disc.setLook({ vinyl: '--color-card', label: '--color-ink' });
    expect(disc.el.hasAttribute('data-light')).toBe(true);
    disc.setLook(look);
    expect(disc.el.hasAttribute('data-light')).toBe(false);
  });

  it('flies the old record out and the new one in, then shows the real disc again', async () => {
    const { disc } = setup();
    const ends: (() => void)[] = [];
    const animate = vi.fn(() => {
      let done = () => {};
      const finished = new Promise<void>((r) => (done = r));
      ends.push(done);
      return { finished, cancel: vi.fn() } as unknown as Animation;
    });
    HTMLElement.prototype.animate = animate as never;
    vi.spyOn(disc.el, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 200, 120, 120));

    disc.swap({ vinyl: '--color-ink', label: '--color-tool-cue' }); // first track: no old record
    expect(document.querySelectorAll('.is-flying')).toHaveLength(1);
    ends.splice(0).forEach((end) => end());
    await Promise.resolve();
    await Promise.resolve();
    expect(document.querySelectorAll('.is-flying')).toHaveLength(0);

    disc.swap(look);
    const copies = [...document.querySelectorAll<HTMLElement>('.is-flying')];
    expect(copies).toHaveLength(2);
    expect(copies[0].style.getPropertyValue('--disc-vinyl')).toBe('var(--color-ink)'); // the old one, leaving
    expect(copies[1].style.getPropertyValue('--disc-vinyl')).toBe('var(--color-tool-eq)'); // the new one
    expect(copies.every((c) => c.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(disc.el.style.visibility).toBe('hidden');
    ends.splice(0).forEach((end) => end());
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelectorAll('.is-flying')).toHaveLength(0);
    expect(disc.el.style.visibility).toBe('');
    // @ts-expect-error jsdom has no animate: put it back
    delete HTMLElement.prototype.animate;
  });
});
