import { describe, expect, it, vi } from 'vitest';
import { createSurvival, DANGER_SECONDS, goalAt, clockWords, GOAL_RATE, WARMUP_SECONDS } from './survival';

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

describe('goalAt', () => {
  it('starts at 0 and rises faster the longer the set runs', () => {
    expect(goalAt(0)).toBe(0);
    expect(goalAt(60)).toBe(GOAL_RATE + 10);
    const first = goalAt(300) - goalAt(240);
    const later = goalAt(900) - goalAt(840);
    expect(later).toBeGreaterThan(first);
  });
});

describe('clockWords', () => {
  it('reads minutes and seconds', () => {
    expect(clockWords(0)).toBe('0:00');
    expect(clockWords(187.9)).toBe('3:07');
  });
});

describe('createSurvival', () => {
  it('waits for the first Play before the clock starts', () => {
    const s = createSurvival();
    s.start(0);
    s.sample(10, 0, false);
    s.sample(20, 0, false);
    expect(s.view().phase).toBe('waiting');
    s.sample(30, 0, true);
    s.sample(90, 0, true);
    expect(s.view().phase).toBe('running');
    expect(s.view().elapsed).toBe(60);
  });

  it('counts only points banked since the set started', () => {
    const s = createSurvival();
    s.start(5000);
    s.sample(0, 5000, true);
    s.sample(30, 5600, true);
    expect(s.view().score).toBe(600);
  });

  it('ends the set after DANGER_SECONDS in a row under half the goal, and keeps the best', () => {
    const onOut = vi.fn();
    const storage = memory();
    const s = createSurvival({ onOut, storage });
    s.start(0);
    s.sample(0, 0, true);
    // The warm-up minute never counts, then a score of 0 is under half the goal at once.
    s.sample(WARMUP_SECONDS - 1, 0, true);
    expect(s.view().danger).toBe(false);
    s.sample(WARMUP_SECONDS + 1, 0, true);
    expect(s.view().danger).toBe(true);
    s.sample(WARMUP_SECONDS + 1 + DANGER_SECONDS - 1, 0, false);
    expect(s.view().phase).toBe('running');
    s.sample(WARMUP_SECONDS + 1 + DANGER_SECONDS, 0, false);
    expect(s.view().phase).toBe('out');
    expect(onOut).toHaveBeenCalledTimes(1);
    const out = onOut.mock.calls[0][0];
    expect(out.elapsed).toBe(WARMUP_SECONDS + 1 + DANGER_SECONDS);
    expect(out.newBest).toBe(true);
    // The card keeps the time it ended at.
    s.sample(1000, 0, false);
    expect(s.view().elapsed).toBe(WARMUP_SECONDS + 1 + DANGER_SECONDS);
    // A new set remembers the best.
    expect(createSurvival({ storage }).view().best).toBe(WARMUP_SECONDS + 1 + DANGER_SECONDS);
  });

  it('starts the danger clock again once the score climbs back over half the goal', () => {
    const onOut = vi.fn();
    const s = createSurvival({ onOut });
    s.start(0);
    s.sample(0, 0, true);
    s.sample(200, 0, true);
    expect(s.view().danger).toBe(true);
    // A big line lands.
    s.sample(201, 5000, true);
    expect(s.view().danger).toBe(false);
    expect(s.view().dangerLeft).toBe(DANGER_SECONDS);
    // The goal catches up again later; the full five minutes are needed again.
    let t = 201;
    while (s.view().phase === 'running' && t < 3000) s.sample((t += 1), 5000, true);
    const fell = goalAt(t - DANGER_SECONDS);
    expect(fell * 0.5).toBeGreaterThan(5000 - 1);
    expect(onOut).toHaveBeenCalledTimes(1);
  });

  it('stops cleanly', () => {
    const s = createSurvival();
    s.start(0);
    expect(s.isOn()).toBe(true);
    s.stop();
    expect(s.isOn()).toBe(false);
    expect(s.view().phase).toBe('off');
  });
});
