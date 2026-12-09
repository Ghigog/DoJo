import { describe, expect, it } from 'vitest';
import { createScrubAim } from './scrub-aim';

describe('createScrubAim', () => {
  it('follows the pointer while it sweeps: up is further back, down is the front', () => {
    const aim = createScrubAim(0, 4);
    expect(aim.move(0.9)).toBe(0);
    expect(aim.move(0.6)).toBe(1);
    expect(aim.move(0.1)).toBe(3);
    expect(aim.move(0.9)).toBe(0);
  });

  it('with two cards, a rested back card stays while the pointer heads down to click it', () => {
    const aim = createScrubAim(0, 2);
    expect(aim.move(0.2)).toBe(1);
    expect(aim.settle()).toBe(1);
    expect(aim.move(0.6)).toBe(1);
    expect(aim.holding()).toBe(true);
    expect(aim.move(0.95)).toBe(1);
    expect(aim.leave('bottom')).toBe(1);
  });

  it('resting again while holding picks the card under the pointer', () => {
    const aim = createScrubAim(0, 2);
    aim.move(0.2);
    aim.settle();
    aim.move(0.8);
    expect(aim.settle()).toBe(0);
  });

  it('coming back up releases the hold and follows again', () => {
    const aim = createScrubAim(0, 4);
    aim.move(0.6);
    aim.settle(); // card 1
    expect(aim.move(0.9)).toBe(1);
    expect(aim.move(0.1)).toBe(3);
    expect(aim.holding()).toBe(false);
  });

  it('a fast sweep that leaves at the bottom lands on the front card, at the top on the back one', () => {
    const aim = createScrubAim(0, 5);
    aim.move(0.05);
    expect(aim.leave('bottom')).toBe(0);
    aim.move(0.9);
    expect(aim.leave('top')).toBe(4);
  });

  it('leaving at the side keeps the card', () => {
    const aim = createScrubAim(0, 5);
    aim.move(0.3);
    expect(aim.leave('side')).toBe(3);
  });

  it('reset starts over without a rested card', () => {
    const aim = createScrubAim(0, 3);
    aim.move(0.1);
    aim.settle();
    aim.reset(1, 3);
    expect(aim.holding()).toBe(false);
    expect(aim.move(0.9)).toBe(0);
  });

  it('does nothing without cards', () => {
    const aim = createScrubAim(0, 0);
    expect(aim.move(0.5)).toBe(0);
    expect(aim.settle()).toBe(0);
    expect(aim.leave('top')).toBe(0);
  });
});
