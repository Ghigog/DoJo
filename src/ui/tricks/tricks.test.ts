import { describe, expect, it, vi } from 'vitest';
import { addTrick, tierFor } from '../../game/tricks/scoring';
import { createTricks, LAND_MS, MAX_POPS, MOOD_MS } from './tricks';
import { ICON_IDS, trickIcon } from './icons';

function rig() {
  const timers: { fn: () => void; ms: number }[] = [];
  const onMood = vi.fn();
  const t = createTricks({
    onMood,
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
    clearTimeout: () => {},
  });
  const flush = () => {
    while (timers.length) timers.shift()!.fn();
  };
  return { t, timers, onMood, flush };
}

describe('trick HUD', () => {
  it('starts Cold at zero, with the meter labelled', () => {
    const { t } = rig();
    expect(t.board.dataset.tier).toBe('cold');
    expect(t.board.querySelector('output')!.textContent).toBe('0');
    const meter = t.board.querySelector('[role=meter]')!;
    expect(meter.getAttribute('aria-valuenow')).toBe('0');
    expect(meter.textContent).toContain('Cold ×1');
    expect(t.pops.dataset.state).toBe('idle');
  });

  it('pops each trick with its band, points and modifiers, then the line total', () => {
    const { t } = rig();
    t.handle({ type: 'open' });
    const first = addTrick([], 'swop', 'high', ['peng']);
    t.handle({ type: 'trick', entries: first, line: first, pending: 0 });
    const second = addTrick(first, 'raida', undefined, []);
    t.handle({ type: 'trick', entries: second, line: [...first, ...second], pending: 0 });
    const pops = [...t.pops.querySelectorAll('.dojo-trick-pop')].map((p) => p.textContent);
    expect(pops[0]).toContain('Swop! Highs');
    expect(pops[0]).toContain('+600');
    expect(pops[0]).toContain('Peng!');
    expect(pops).toContainEqual(expect.stringContaining('The Blend'));
    expect(t.pops.querySelector('.dojo-tricks-total')!.textContent).toBe('1,250 × 3 combo × 1');
  });

  it('keeps only the last few popups', () => {
    const { t } = rig();
    let line = addTrick([], 'kat', undefined, []);
    for (let i = 0; i < 6; i++) {
      const next = addTrick(line, 'kat', undefined, []);
      line = [...line, ...next];
      t.handle({ type: 'trick', entries: next, line, pending: 0 });
    }
    expect(t.pops.querySelectorAll('.dojo-trick-pop').length).toBe(MAX_POPS);
  });

  it('banks a landed line: score, heat, a cheer, then fades', () => {
    const { t, timers, onMood, flush } = rig();
    const line = addTrick([], 'drop', undefined, []);
    t.handle({ type: 'trick', entries: line, line, pending: 300 });
    t.handle({ type: 'land', line, total: 300, heatGain: 20, heat: 30, tier: tierFor(30), score: 1300 });
    expect(t.board.querySelector('output')!.textContent).toBe('1,300');
    expect(t.board.dataset.tier).toBe('warm');
    expect(t.pops.querySelector('.dojo-tricks-total')!.textContent).toBe('Landed +300');
    expect(onMood).toHaveBeenLastCalledWith('cheer');
    expect(timers.some((x) => x.ms === LAND_MS)).toBe(true);
    expect(timers.some((x) => x.ms === MOOD_MS)).toBe(true);
    flush();
    expect(t.pops.dataset.state).toBe('idle');
    expect(onMood).toHaveBeenLastCalledWith('neutral');
  });

  it('celebrates reaching On fire', () => {
    const { t, onMood } = rig();
    t.handle({ type: 'land', line: [], total: 0, heatGain: 0, heat: 80, tier: tierFor(80), score: 10 });
    expect(onMood).toHaveBeenLastCalledWith('celebrate');
    expect(t.board.dataset.tier).toBe('on-fire');
  });

  it('shows a bail card with the tip, what was lost, and a hmm', () => {
    const { t, onMood } = rig();
    t.handle({ type: 'bail', id: 'rank', lost: 450, heat: 0, tier: tierFor(0) });
    const card = t.pops.querySelector('.dojo-trick-bail')!;
    expect(card.textContent).toContain('Rank! Mud');
    expect(card.textContent).toContain('Swop them.');
    expect(t.pops.querySelector('.dojo-tricks-total')!.textContent).toBe('Line lost −450');
    expect(onMood).toHaveBeenLastCalledWith('hmm');
  });

  it('cools the meter on heat events', () => {
    const { t } = rig();
    t.handle({ type: 'heat', heat: 55, tier: tierFor(55) });
    expect(t.board.dataset.tier).toBe('hot');
    expect(t.board.querySelector('[role=meter]')!.getAttribute('aria-valuetext')).toBe('Hot, points ×2');
  });
});

describe('trick icons', () => {
  it('draws every trick and bail with tokens only, never raw hex', () => {
    for (const id of ICON_IDS) {
      const svg = trickIcon(id);
      expect(svg).toMatch(/^<svg[^>]+aria-hidden="true"/);
      expect(svg).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    }
    expect(trickIcon('the-blend')).toBe(trickIcon('combo'));
  });
});
