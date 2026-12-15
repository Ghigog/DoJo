import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeckSnap, Snapshot } from '../../game/tricks/signals';
import { createMatchView, LINGER_MS } from './match-view';

const deck = (position: number, playing = true): DeckSnap => ({
  playing,
  position,
  cue: 0,
  bpm: 120,
  beatOffset: 0,
  tempo: 0,
  key: null,
  volume: 1,
  eq: { low: 0, mid: 0, high: 0 },
});
const snap = (a: DeckSnap, b: DeckSnap, t = 0): Snapshot => ({ t, decks: { A: a, B: b }, crossfader: 0, level: 0 });

describe('match view', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows while hands are on the deck and lingers a moment after', () => {
    const view = createMatchView({ id: 'B', clock: () => 0 });
    view.sample(snap(deck(10), deck(9.9)));
    expect(view.isShown()).toBe(false);
    view.setHands(true);
    expect(view.isShown()).toBe(true);
    expect(view.el.hasAttribute('data-show')).toBe(true);
    expect(view.badge.hasAttribute('data-show')).toBe(true);
    expect(view.badge.textContent).toBe('B100ms<');
    view.setHands(false);
    vi.advanceTimersByTime(LINGER_MS - 100);
    expect(view.isShown()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(view.isShown()).toBe(false);
  });

  it('stays hidden with nothing to match against', () => {
    const view = createMatchView({ id: 'B', clock: () => 0 });
    view.sample(snap(deck(10, false), deck(9.9)));
    view.setHands(true);
    expect(view.isShown()).toBe(false);
  });

  it('a let-go without a touch first shows nothing', () => {
    const view = createMatchView({ id: 'A', clock: () => 0 });
    view.sample(snap(deck(10), deck(9.9)));
    view.setHands(false);
    expect(view.isShown()).toBe(false);
  });
});
