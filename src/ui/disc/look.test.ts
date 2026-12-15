import { describe, expect, it } from 'vitest';
import { generatedCover, tapeColour } from '../../library/cover';
import { isLightVinyl, lookForName, lookFromShell, tapeLook } from './look';

describe('disc look', () => {
  it('gives each track of an album its own cassette colour, as the crate shows it', () => {
    const album = { id: 'mix', tracks: [{ key: 'a' }, { key: 'b' }, { key: 'c' }] };
    expect(tapeLook(album, 'a').vinyl).toBe(tapeColour('mix', 0));
    expect(tapeLook(album, 'b').vinyl).toBe(tapeColour('mix', 1));
    expect(tapeLook(album, 'a').vinyl).not.toBe(tapeLook(album, 'b').vinyl);
  });

  it('puts a card label on the shell colour, ink on a card shell', () => {
    expect(lookFromShell('--color-tool-eq')).toEqual({ vinyl: '--color-tool-eq', label: '--color-card' });
    expect(lookFromShell('--color-card')).toEqual({ vinyl: '--color-card', label: '--color-ink' });
  });

  it('colours a track with no cassette by its name', () => {
    const cover = generatedCover('Low Tide');
    expect(lookForName('Low Tide')).toEqual({ vinyl: cover.bg, label: cover.c1 });
  });

  it('gives light vinyls ink grooves', () => {
    expect(isLightVinyl({ vinyl: '--color-card', label: '--color-ink' })).toBe(true);
    expect(isLightVinyl({ vinyl: '--color-tool-volume', label: '--color-ink' })).toBe(true);
    expect(isLightVinyl({ vinyl: '--color-ink', label: '--color-card' })).toBe(false);
  });
});
