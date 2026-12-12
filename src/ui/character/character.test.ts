import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFETTI_MS, createCharacter } from './character';

const base = { getLevel: () => 0, isPlaying: () => false };
const made: ReturnType<typeof createCharacter>[] = [];
function make(opts: Partial<Parameters<typeof createCharacter>[0]> = {}) {
  const c = createCharacter({ ...base, ...opts });
  made.push(c);
  return c;
}

afterEach(() => {
  made.splice(0).forEach((c) => c.destroy());
  vi.useRealTimers();
});

describe('createCharacter', () => {
  it('hops when pleased and shakes its head when not', () => {
    const c = make();
    c.setMood('cheer');
    expect(c.el.dataset.react).toBe('bounce');
    c.setMood('hmm');
    expect(c.el.dataset.react).toBe('shake');
    c.setMood('celebrate');
    expect(c.el.dataset.react).toBe('bounce');
  });
  it('still works with only getLevel and isPlaying', () => {
    const c = make();
    expect(c.el.querySelector('.coach-svg')).not.toBeNull();
    expect(c.getMood()).toBe('neutral');
  });
  it('wears its belt as data-belt, white (none) by default', () => {
    const c = make();
    expect(c.el.dataset.belt).toBeUndefined();
    expect(c.el.querySelector('.coach-body path:last-child')?.getAttribute('fill')).toContain('--coach-jacket');
    c.setBelt('eq');
    expect(c.el.dataset.belt).toBe('eq');
    expect(c.getBelt()).toBe('eq');
    c.setBelt(null);
    expect(c.getBelt()).toBeNull();
    expect(make({ belt: 'special' }).el.dataset.belt).toBe('special');
  });
  it('takes a fixed detail level', () => {
    const c = make({ detail: 'mini' });
    expect(c.el.dataset.detail).toBe('mini');
    expect(c.el.querySelector('.coach-pocket')).toBeNull();
    c.setDetail('full');
    expect(c.el.querySelector('.coach-pocket')).not.toBeNull();
  });
  it('setMood swaps only the face group', () => {
    const c = make({ detail: 'full' });
    const crown = c.el.querySelector('.coach-crown');
    const faceGroup = c.el.querySelector('.coach-face');
    c.setMood('cheer');
    expect(c.el.querySelector('.coach-crown')).toBe(crown);
    expect(c.el.querySelector('.coach-face')).toBe(faceGroup);
    expect(faceGroup!.getAttribute('data-mood')).toBe('cheer');
    expect(faceGroup!.querySelector('.coach-mouth')).not.toBeNull();
  });
  it('bursts confetti on celebrate, then clears it', () => {
    vi.useFakeTimers();
    const c = make({ detail: 'full' });
    c.setMood('celebrate');
    expect(c.el.querySelectorAll('.coach-confetto').length).toBe(7);
    vi.advanceTimersByTime(CONFETTI_MS);
    expect(c.el.querySelectorAll('.coach-confetto').length).toBe(0);
  });
  it('skips the confetti under reduced motion', () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce') })) as unknown as typeof window.matchMedia;
    try {
      const c = make({ detail: 'full' });
      c.setMood('celebrate');
      expect(c.el.querySelectorAll('.coach-confetto').length).toBe(0);
      expect(c.el.querySelector('.coach-face')!.getAttribute('data-mood')).toBe('celebrate');
    } finally {
      window.matchMedia = original;
    }
  });
});
