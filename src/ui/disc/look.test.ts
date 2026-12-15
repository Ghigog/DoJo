import { describe, expect, it } from 'vitest';
import { generatedCover } from '../../library/cover';
import { isLightVinyl, lookForName, lookFromCover, lookFromPixels, parseHex } from './look';

const PALETTE = [
  { name: '--color-ink', rgb: [17, 17, 17] as [number, number, number] },
  { name: '--color-tool-eq', rgb: [255, 92, 168] as [number, number, number] },
  { name: '--color-tool-volume', rgb: [255, 208, 0] as [number, number, number] },
];

const pixels = (...colours: [number, number, number, number][]) => new Uint8ClampedArray(colours.flat());

describe('disc look', () => {
  it('takes the vinyl from the sleeve and the label from its printed disc', () => {
    const cover = generatedCover('Low Tide');
    expect(lookFromCover(cover)).toEqual({ vinyl: cover.bg, label: cover.c1 });
    expect(lookForName('Low Tide')).toEqual(lookFromCover(cover));
  });

  it('gives light vinyls ink grooves', () => {
    expect(isLightVinyl({ vinyl: '--color-card', label: '--color-ink' })).toBe(true);
    expect(isLightVinyl({ vinyl: '--color-tool-volume', label: '--color-ink' })).toBe(true);
    expect(isLightVinyl({ vinyl: '--color-ink', label: '--color-card' })).toBe(false);
  });

  it('reads hex tokens', () => {
    expect(parseHex(' #ff5ca8')).toEqual([255, 92, 168]);
    expect(parseHex('var(--x)')).toBeNull();
  });

  it('matches art to its two commonest palette colours, skipping see-through pixels', () => {
    const art = pixels(
      [250, 90, 160, 255],
      [240, 100, 170, 255],
      [245, 95, 165, 255],
      [20, 20, 20, 255],
      [10, 10, 10, 255],
      [255, 210, 10, 0],
      [255, 210, 10, 0],
      [255, 210, 10, 0],
      [255, 210, 10, 0],
    );
    expect(lookFromPixels(art, PALETTE)).toEqual({ vinyl: '--color-tool-eq', label: '--color-ink' });
  });

  it('reads nothing from fully see-through art', () => {
    expect(lookFromPixels(pixels([1, 2, 3, 0]), PALETTE)).toBeNull();
  });
});
