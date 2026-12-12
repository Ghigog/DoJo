import { describe, expect, it } from 'vitest';
import { addTrick, bailHeat, comboOf, landLine, lineTotal, tierFor, type LineEntry } from './scoring';

describe('scoring', () => {
  it('pays repeats less and adds modifier bonuses', () => {
    const line: LineEntry[] = [];
    line.push(...addTrick(line, 'kat', undefined, []));
    line.push(...addTrick(line, 'kat', undefined, ['peng']));
    expect(line.map((e) => e.points)).toEqual([250, 188]);
    expect(comboOf(line)).toBe(1);
  });

  it('pops a named combo when its parts land in one line', () => {
    const line: LineEntry[] = [];
    line.push(...addTrick(line, 'raida', undefined, []));
    const added = addTrick(line, 'swop', 'high', []);
    expect(added.map((e) => e.name)).toEqual(['Swop!', 'Kickflip!']);
  });

  it('Weeva! is a Wosha! on all three bands, not the swaps', () => {
    const line: LineEntry[] = [];
    for (const band of ['high', 'mid'] as const) line.push(...addTrick(line, 'wosha', band, []));
    expect(addTrick(line, 'wosha', 'low', []).map((e) => e.key)).toEqual(['wosha:low', 'combo:weeva']);
    const swaps: LineEntry[] = [];
    for (const band of ['low', 'mid', 'high'] as const) swaps.push(...addTrick(swaps, 'swop', band, []));
    expect(addTrick(swaps, 'blenda', undefined, []).map((e) => e.key)).toEqual(['blenda']);
  });

  it('skips a combo the engine blocked, and anything that needs it', () => {
    const line: LineEntry[] = [];
    const blocked = new Set(['trippul'] as const);
    for (const band of ['low', 'mid', 'high'] as const) line.push(...addTrick(line, 'swop', band, [], blocked));
    expect(line.map((e) => e.key)).toEqual(['swop:low', 'swop:mid', 'swop:high']);
    expect(addTrick(line, 'blenda', undefined, [], blocked).map((e) => e.key)).toEqual(['blenda']);
  });

  it('multiplies by combo and heat, and banks heat for a clean line', () => {
    const line: LineEntry[] = [];
    line.push(...addTrick(line, 'raida', undefined, []));
    line.push(...addTrick(line, 'swop', 'high', ['peng']));
    // (250 + 600 + 400) × 3 × 1.5
    expect(lineTotal(line, 40)).toBe(5625);
    const landed = landLine(line, 40, [['raida', 'swop:high', 'combo:kickflip']]);
    expect(landed.heatGain).toBe(35);
    expect(tierFor(landed.heat).name).toBe('On fire');
    expect(bailHeat(80)).toBe(45);
  });
});
