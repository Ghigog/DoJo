import { describe, expect, it, vi } from 'vitest';
import { addTrick, restar, tierFor } from '../../game/tricks/scoring';
import { createTricks, FIRST_HIT_MS, HIT_GAP_MS, knockPower, LAND_MS, LAND_TIP_MS, MAX_POPS, MOOD_MS, progressText, SETTLE_MS } from './tricks';
import { ICON_IDS, trickIcon } from './icons';
import type { Progress } from '../../game/tricks/engine';

function rig(onTip?: (tip: string) => boolean) {
  const timers: { fn: () => void; ms: number; at: number; id: number }[] = [];
  let now = 0;
  let ids = 0;
  const onMood = vi.fn();
  const t = createTricks({
    onMood,
    onTip,
    setTimeout: (fn, ms) => {
      const id = ++ids;
      timers.push({ fn, ms, at: now + ms, id });
      return id;
    },
    clearTimeout: (id) => {
      const i = timers.findIndex((x) => x.id === id);
      if (i >= 0) timers.splice(i, 1);
    },
  });
  /** Runs the timers due in the next `ms`, in time order. */
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!next) break;
      timers.splice(timers.indexOf(next), 1);
      now = next.at;
      next.fn();
    }
    now = end;
  };
  const flush = () => advance(60_000);
  return { t, timers, onMood, flush, advance };
}

describe('trick HUD', () => {
  it('starts Cold at zero, with the meter labelled', () => {
    const { t } = rig();
    expect(t.board.dataset.tier).toBe('cold');
    expect(t.board.querySelector('output')!.textContent).toBe('0');
    const meter = t.board.querySelector('[role=meter]')!;
    expect(meter.getAttribute('aria-valuenow')).toBe('0');
    expect(meter.getAttribute('aria-valuetext')).toBe('Cold, points ×1');
    expect(t.board.querySelector('.dojo-tricks-heat-head')!.textContent).toBe('Cold0 / 100×1');
    expect(t.board.querySelector('.dojo-tricks-combo')!.textContent).toBe('×1Combo');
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
    // ★ by default, with the coach's tip for the next star.
    expect(pops[0]).toBe('HighsSwop!★☆☆+600Peng! +50%Land the swap on a beat for ★★.');
    expect(pops).toContain('Named comboKickflip!+400');
    expect(t.pops.querySelectorAll(':scope > .dojo-sparkles')).toHaveLength(1);
    const flip = [...t.pops.querySelectorAll<HTMLElement>('.dojo-trick-pop')].find((p) => p.textContent!.includes('Kickflip!'))!;
    expect(flip.querySelectorAll('img.dojo-trick-icon').length).toBe(2); // skateboard and cymbals
    // Combos are gold; Swop! is an EQ trick, green.
    expect(flip.style.getPropertyValue('--stripe')).toBe('var(--color-group-special)');
    expect(t.pops.querySelector<HTMLElement>('[data-key="swop:high"]')!.style.getPropertyValue('--stripe')).toBe('var(--color-group-eq)');
    expect(t.pops.dataset.group).toBe('special');
    // No points × combo × heat strip (Nico): the combo shows in the board's circle.
    expect(t.pops.querySelector('.dojo-tricks-total')!.textContent).toBe('Not banked yet');
    const combo = t.board.querySelector<HTMLElement>('.dojo-tricks-combo')!;
    expect(combo.textContent).toBe('×3Combo');
    expect(combo.dataset.live).toBe('true');
  });

  it('swaps a trick\'s card when it earns another star, and drops the Drop! a Dabbul Drop! replaced', () => {
    const { t } = rig();
    t.handle({ type: 'open' });
    const blend = addTrick([], 'blenda', undefined, [], undefined, false, 1);
    t.handle({ type: 'trick', entries: blend, line: blend, pending: 0 });
    const up = restar(blend[0], 3);
    t.handle({ type: 'trick', entries: [up], line: [up], pending: 0, upgrade: true });
    const cards = t.pops.querySelectorAll('.dojo-trick-pop');
    expect(cards).toHaveLength(1);
    expect(cards[0].querySelector('.dojo-trick-stars')!.textContent).toBe('★★★');
    expect(cards[0].querySelector('.dojo-trick-next')).toBeNull();
    const drop = addTrick(blend, 'drop', undefined, [], undefined, false, 3);
    t.handle({ type: 'trick', entries: drop, line: [up, ...drop], pending: 0 });
    const dabbul = addTrick([up], 'dabbul', undefined, []);
    t.handle({ type: 'trick', entries: dabbul, line: [up, ...dabbul], pending: 0, replaced: ['drop'] });
    expect([...t.pops.querySelectorAll<HTMLElement>('.dojo-trick-pop')].map((c) => c.dataset.key)).toEqual(['blenda', 'dabbul']);
    expect(t.pops.querySelector('[data-key=dabbul] .dojo-trick-stars')).toBeNull();
  });

  it('shows long tricks under way as bars with their star marks, and clears them when the line lands', () => {
    const { t } = rig();
    t.handle({ type: 'open' });
    t.handle({
      type: 'progress',
      items: [{ key: 'raida', id: 'raida', value: 5, max: 8, unit: 'beats', marks: [{ at: 4, stars: 2 }, { at: 8, stars: 3 }] }],
    });
    const row = t.pops.querySelector<HTMLElement>('.dojo-progress')!;
    expect(row.textContent).toBe('Raida!★★★★★1 / 2 bars');
    expect(row.style.getPropertyValue('--stripe')).toBe('var(--color-group-fade)');
    expect([...row.querySelectorAll<HTMLElement>('.dojo-progress-mark')].map((m) => m.dataset.reached)).toEqual(['true', 'false']);
    expect(row.querySelector('[role=progressbar]')!.getAttribute('aria-valuetext')).toBe('1 / 2 bars');
    expect(progressText({ value: 3, max: 8, unit: 'cuts' })).toBe('3 / 8 cuts');
    t.handle({ type: 'land', line: [], total: 0, heatGain: 0, heat: 0, tier: tierFor(0), score: 0 });
    expect(t.pops.querySelector('.dojo-progress')).toBeNull();
  });

  it('hides the popup once its last bar goes with no trick in the line, rather than leave an empty box', () => {
    const { t } = rig();
    t.handle({ type: 'open', out: 'A', in: 'B' });
    expect(t.pops.dataset.blank).toBe('true');
    const raida: Progress = { key: 'raida', id: 'raida', value: 1, max: 8, unit: 'beats', marks: [] };
    t.handle({ type: 'progress', items: [raida] });
    expect(t.pops.dataset.blank).toBe('false');
    t.handle({ type: 'progress', items: [] });
    expect(t.pops.dataset.state).toBe('line');
    expect(t.pops.dataset.blank).toBe('true');
  });

  it('leaves the Marsta! hold and guide out: they show beside the coach as Syncing… / Synced!', () => {
    const { t } = rig();
    const marsta: Progress = { key: 'marsta', id: 'marsta', value: 2, max: 4, unit: 'beats', marks: [{ at: 4, stars: 1 }], hint: 'Locked.' };
    t.handle({ type: 'progress', items: [marsta] });
    expect(t.pops.dataset.state).toBe('idle');
    t.handle({ type: 'open', out: 'A', in: 'B' });
    const raida: Progress = { key: 'raida', id: 'raida', value: 1, max: 8, unit: 'beats', marks: [] };
    t.handle({ type: 'progress', items: [marsta, raida] });
    expect([...t.pops.querySelectorAll<HTMLElement>('.dojo-progress')].map((r) => r.dataset.key)).toEqual(['raida']);
  });

  it('shows a helper with no bar as the trick name and its line', () => {
    const { t } = rig();
    const drop: Progress = { key: 'drop:tip', id: 'drop', value: 0, max: 1, unit: 'tip', marks: [], hint: 'Press Play on a beat.' };
    t.handle({ type: 'progress', items: [drop] });
    const row = t.pops.querySelector<HTMLElement>('.dojo-progress')!;
    expect(row.dataset.tip).toBe('true');
    expect(row.querySelector('[role=progressbar]')).toBeNull();
    expect(row.querySelector('.dojo-progress-name')!.textContent).toBe('Drop!');
    expect(row.querySelector('.dojo-progress-hint')!.textContent).toBe('Press Play on a beat.');
  });

  it('says how to bank an open line, and why it dropped when the new deck goes out first', () => {
    const { t, flush } = rig();
    t.handle({ type: 'open', out: 'A', in: 'B' });
    const marsta = addTrick([], 'marsta', undefined, []);
    t.handle({ type: 'trick', entries: marsta, line: marsta, pending: 0 });
    expect(t.pops.querySelector('.dojo-tricks-unbanked')!.textContent).toBe('Not banked yetTake deck A out');
    // A helper arrives as the line drops: it waits until the dropped card has faded.
    t.handle({ type: 'cancel', back: 'B' });
    const held: Progress = { key: 'scratcha:tip', id: 'scratcha', value: 0, max: 1, unit: 'tip', marks: [], hint: 'Let go when the playhead turns blue.' };
    t.handle({ type: 'progress', items: [held] });
    expect(t.pops.querySelector('.dojo-tricks-unbanked')!.textContent).toBe('Not bankedDeck B went out first');
    expect(t.pops.querySelector('.dojo-progress')).toBeNull();
    flush();
    expect(t.pops.querySelector('.dojo-trick-pop')).toBeNull();
    expect(t.pops.querySelector('.dojo-tricks-unbanked')).toBeNull();
    expect(t.pops.querySelector('.dojo-progress-hint')!.textContent).toBe('Let go when the playhead turns blue.');
  });

  it('lays the popups over the board, not over the stage', () => {
    const { t } = rig();
    expect(t.pops.parentElement).toBe(t.board);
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
    expect(t.pops.querySelector('.dojo-trick-note')!.textContent).toBe('again · quarter');
  });

  it('banks a landed line with no multipliers at once: its sticker, name, points, heat, a cheer, then fades', () => {
    const { t, timers, onMood, flush } = rig();
    const line = addTrick([], 'drop', undefined, [], new Set(), false, 3);
    t.handle({ type: 'trick', entries: line, line, pending: 300 });
    t.handle({ type: 'land', line, total: 300, heatGain: 20, heat: 30, tier: tierFor(30), score: 1300 });
    // Cold (×1) and one trick (×1): nothing to fly in, so the score and the new tier show at once.
    expect(t.board.querySelector('output')!.textContent).toBe('1,300');
    expect(t.board.dataset.tier).toBe('warm');
    expect(t.board.querySelector('.dojo-tricks-tier')!.textContent).toBe('Warm');
    expect(t.board.querySelector('.dojo-tricks-gain')!.textContent).toBe('+20 heat');
    const stamp = t.pops.querySelector('.dojo-tricks-stamp')!;
    expect(stamp.textContent).toBe('Drop!★★★+300');
    expect(stamp.querySelector('.dojo-trick-icons img')!.outerHTML).toBe(trickIcon('drop').join(''));
    expect(stamp.querySelector('.dojo-trick-next')).toBeNull(); // ★★★: nothing to tip
    expect(t.pops.querySelector('.dojo-tricks-unbanked')).toBeNull();
    expect(onMood).toHaveBeenLastCalledWith('cheer');
    expect(timers.some((x) => x.ms === LAND_MS)).toBe(true);
    expect(timers.some((x) => x.ms === MOOD_MS)).toBe(true);
    flush();
    expect(t.pops.dataset.state).toBe('idle');
    expect(onMood).toHaveBeenLastCalledWith('neutral');
  });

  it('lands the heat multiplier, then the combo, on the trick\'s points before the score banks', () => {
    const { t, advance, onMood } = rig();
    t.handle({ type: 'heat', heat: 30, tier: tierFor(30) }); // Warm, ×1.5
    t.handle({ type: 'open' });
    const first = addTrick([], 'raida', undefined, [], new Set(), false, 2);
    const second = addTrick(first, 'swop', 'low', [], new Set(), false, 1);
    const line = [...first, ...second];
    t.handle({ type: 'trick', entries: second, line, pending: 0 });
    const sum = line.reduce((n, e) => n + e.points, 0);
    const n = new Set(line.map((e) => e.key)).size; // Raida!, Swop! and the Kickflip! they make
    const total = Math.round(sum * n * 1.5);
    t.handle({ type: 'land', line, total, heatGain: 15, heat: 45, tier: tierFor(45), score: total });
    const pts = () => t.pops.querySelector('.dojo-tricks-stamp-pts')!.textContent;
    const note = () => t.pops.querySelector('.dojo-tricks-stamp-note')!.textContent;
    const combo = () => t.board.querySelector('.dojo-tricks-combo-mult')!.textContent;
    // The newest trick's name (here the combo the two made), the points before any multiplier, the bar already full.
    expect(t.pops.querySelector('.dojo-tricks-stamp-title')!.textContent).toBe('Kickflip!');
    expect(pts()).toBe(`+${sum.toLocaleString('en-US')}`);
    expect(t.board.querySelector('.dojo-tricks-heat-value')!.textContent).toBe('45 / 100');
    expect(t.board.querySelector('output')!.textContent).toBe('0');
    expect(combo()).toBe(`×${n}`);
    expect(onMood).not.toHaveBeenCalled();
    advance(FIRST_HIT_MS);
    expect(pts()).toBe(`+${Math.round(sum * 1.5).toLocaleString('en-US')}`);
    expect(note()).toBe('×1.5 Warm');
    advance(HIT_GAP_MS);
    expect(pts()).toBe(`+${total.toLocaleString('en-US')}`);
    expect(note()).toBe(`×1.5 Warm · ×${n} Combo`);
    expect(combo()).toBe('×1');
    expect(t.board.querySelector('output')!.textContent).toBe('0');
    advance(SETTLE_MS);
    expect(t.board.querySelector('output')!.textContent).toBe(total.toLocaleString('en-US'));
    expect(onMood).toHaveBeenLastCalledWith('cheer');
  });

  it('knocks the sticker back harder for a bigger multiplier', () => {
    expect(knockPower(1.5)).toBeLessThan(knockPower(2));
    expect(knockPower(2)).toBeLessThan(knockPower(3));
  });

  it('puts a landing\'s end in place at once when a new line opens mid-way', () => {
    const { t } = rig();
    t.handle({ type: 'heat', heat: 30, tier: tierFor(30) });
    const line = addTrick([], 'kat', undefined, [], new Set(), false, 1);
    t.handle({ type: 'land', line, total: 999, heatGain: 10, heat: 40, tier: tierFor(40), score: 999 });
    expect(t.board.querySelector('output')!.textContent).toBe('0');
    t.handle({ type: 'open' });
    expect(t.board.querySelector('output')!.textContent).toBe('999');
  });

  it('gives the next-star tip to the coach when he can say it, else to the card, a little longer', () => {
    const said: string[] = [];
    const coach = rig((tip) => (said.push(tip), true));
    const line = addTrick([], 'marsta', undefined, [], new Set(), false, 2);
    coach.t.handle({ type: 'open', out: 'A', in: 'B', solo: true });
    coach.t.handle({ type: 'trick', entries: line, line, pending: 200 });
    coach.t.handle({ type: 'land', line, total: 200, heatGain: 10, heat: 10, tier: tierFor(10), score: 200 });
    expect(said).toEqual(['Line up the bars and hold 4 for ★★★.']);
    expect(coach.t.pops.querySelector('.dojo-trick-next')).toBeNull();
    expect(coach.timers.some((x) => x.ms === LAND_MS)).toBe(true);

    const busy = rig(() => false);
    busy.t.handle({ type: 'open', out: 'A', in: 'B', solo: true });
    busy.t.handle({ type: 'trick', entries: line, line, pending: 200 });
    busy.t.handle({ type: 'land', line, total: 200, heatGain: 10, heat: 10, tier: tierFor(10), score: 200 });
    expect(busy.t.pops.querySelector('.dojo-trick-next')!.textContent).toBe('Line up the bars and hold 4 for ★★★.');
    expect(busy.timers.some((x) => x.ms === LAND_TIP_MS)).toBe(true);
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
    const card = t.pops.querySelector('.dojo-tricks-stamp.is-bail')!;
    expect(card.textContent).toBe('Rank!MudTwo bass lines at once. Swop them.450 points lost · heat −35');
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
  it('has Dylan\'s art for every trick, combo and bail', () => {
    for (const id of ICON_IDS) {
      for (const html of trickIcon(id)) {
        expect(html).toMatch(/^<img class="dojo-trick-icon" src="[^"]+\.png" alt="" aria-hidden="true"/);
      }
    }
    // Swop! shows its band; Kickflip! wears Raida! and the high Swop!.
    expect(trickIcon('swop', 'high')).not.toEqual(trickIcon('swop', 'low'));
    expect(trickIcon('swop')).toEqual(trickIcon('swop', 'low'));
    expect(trickIcon('kickflip')).toEqual([...trickIcon('raida'), ...trickIcon('swop', 'high')]);
  });
});

describe('trick HUD buttons', () => {
  it('opens the trick list from the score, the heat and the combo, each on its own tab', () => {
    const opened: string[] = [];
    const t = createTricks({ onOpenList: (part) => opened.push(part) });
    t.board.querySelector<HTMLButtonElement>('button.dojo-tricks-score')!.click();
    t.board.querySelector<HTMLButtonElement>('button.dojo-tricks-heat-box')!.click();
    t.board.querySelector<HTMLButtonElement>('button.dojo-tricks-combo')!.click();
    expect(opened).toEqual(['tricks', 'heat', 'combos']);
    expect(t.board.querySelector('.dojo-tricks-combo')!.getAttribute('aria-label')).toBe('Combo ×1. Show the combos');
    expect(t.board.querySelector('.dojo-tricks-heat-box')!.getAttribute('aria-label')).toContain('Cold');
  });
});
