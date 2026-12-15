import { describe, expect, it } from 'vitest';
import { createCoachSay, SAY_FADE_MS, SAY_MS } from './coach-say';

describe('coach say', () => {
  it('says one line, then fades and hides', () => {
    const timers: { fn: () => void; ms: number }[] = [];
    const say = createCoachSay({ setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout: () => {} });
    expect(say.isShowing()).toBe(false);
    say.say('Spread the fade over 2 bars for ★★★.');
    expect(say.el.textContent).toBe('Spread the fade over 2 bars for ★★★.');
    expect(say.isShowing()).toBe(true);
    expect(timers.at(-1)!.ms).toBe(SAY_MS);
    timers.shift()!.fn();
    expect(say.el.dataset.fading).toBe('true');
    expect(timers.at(-1)!.ms).toBe(SAY_FADE_MS);
    timers.shift()!.fn();
    expect(say.isShowing()).toBe(false);
  });

  it('clears at once', () => {
    const say = createCoachSay({ setTimeout: () => 0, clearTimeout: () => {} });
    say.say('Hi.');
    say.clear();
    expect(say.isShowing()).toBe(false);
    expect(say.el.textContent).toBe('');
  });
});
