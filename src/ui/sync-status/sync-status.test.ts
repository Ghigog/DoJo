import { describe, expect, it } from 'vitest';
import type { Progress } from '../../game/tricks/engine';
import { createSyncStatus, firstSentence, FADE_MS, SYNCED_MS } from './sync-status';

function rig() {
  const timers: { fn: () => void; ms: number }[] = [];
  const s = createSyncStatus({ setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout: () => {} });
  const flush = () => {
    while (timers.length) timers.shift()!.fn();
  };
  return { s, timers, flush };
}
const marsta = (hint: string, value = 0): Progress =>
  ({ key: 'marsta', id: 'marsta', value, max: 4, unit: 'beats', marks: [{ at: 4, stars: 1 }], hint });

describe('sync status', () => {
  it('says Syncing… with the live gap while the decks come together', () => {
    const { s } = rig();
    expect(s.el.dataset.state).toBe('idle');
    s.progress([marsta('Deck B 40 ms ahead: hold its record back.')]);
    expect(s.el.dataset.state).toBe('syncing');
    expect(s.el.querySelector('.dojo-sync-word')!.textContent).toBe('Syncing…');
    expect(s.el.querySelector('.dojo-sync-detail')!.textContent).toBe('Deck B 40 ms ahead: hold its record back.');
    // Far apart again: gone.
    s.progress([]);
    expect(s.el.dataset.state).toBe('idle');
  });

  it('keeps one short line: no star tips', () => {
    expect(firstSentence('Locked. Bars 1 beat apart: ★★★ needs them in line.')).toBe('Locked.');
  });

  it('says Synced! only once the kicks lock, then fades away and stays gone for that match', () => {
    const { s, timers, flush } = rig();
    // A ★ Marsta! can land with the kicks 1/8 beat apart: still Syncing….
    s.progress([marsta('Deck B 80 ms behind: push its record on.')]);
    expect(s.el.dataset.state).toBe('syncing');
    // On the spot but not held 4 beats yet (or swept past it): still Syncing….
    s.progress([marsta('Hold it there.')]);
    expect(s.el.dataset.state).toBe('syncing');
    expect(s.el.querySelector('.dojo-sync-detail')!.textContent).toBe('Hold it there.');
    s.progress([marsta('Locked. Bars 1 beat apart: ★★★ needs them in line.', 3)]);
    expect(s.el.querySelector('.dojo-sync-word')!.textContent).toBe('Synced!');
    expect(timers.map((t) => t.ms)).toEqual([SYNCED_MS]);
    timers.shift()!.fn();
    expect(s.el.dataset.fading).toBe('true');
    expect(timers.map((t) => t.ms)).toEqual([FADE_MS]);
    flush();
    expect(s.el.dataset.state).toBe('idle');
    // A wobble round the lock stays quiet.
    s.progress([marsta('Deck B 14 ms ahead: hold its record back.')]);
    s.progress([marsta('Hold it there.')]);
    s.progress([marsta('Locked.')]);
    expect(s.el.dataset.state).toBe('idle');
    // Clearly apart again: Syncing….
    s.progress([marsta('Deck B 60 ms ahead: hold its record back.')]);
    expect(s.el.dataset.state).toBe('syncing');
  });

  it('says Synced! once after the Sync button too, then stays gone while it holds', () => {
    const { s, flush } = rig();
    s.progress([marsta('Synced! No Marsta.')]);
    expect(s.el.dataset.state).toBe('synced');
    flush();
    s.progress([marsta('Synced! No Marsta.')]);
    expect(s.el.dataset.state).toBe('idle');
    // Apart, then close again: Syncing… once more.
    s.progress([]);
    s.progress([marsta('Deck B 0.4% too slow: tempo slider right.')]);
    expect(s.el.dataset.state).toBe('syncing');
  });
});
