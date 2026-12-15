/**
 * The record's colours, from the track's cassette in the crate: the vinyl is the cassette shell's
 * colour, with a card label like the cassette's (ink on a card shell).
 */
import { generatedCover, tapeColour } from '../../library/cover';

export interface DiscLook {
  /** Token names (`--color-…`). */
  vinyl: string;
  label: string;
}

/** Vinyls light enough that card-coloured grooves wouldn't show: they get ink grooves. */
const LIGHT = new Set(['--color-card', '--color-tool-volume', '--color-ground']);

export const isLightVinyl = (look: DiscLook): boolean => LIGHT.has(look.vinyl);

/** A record in a cassette shell's colour. */
export function lookFromShell(shell: string): DiscLook {
  return { vinyl: shell, label: shell === '--color-card' ? '--color-ink' : '--color-card' };
}

/** The record for a track picked from a crate: its own cassette's colour, as the crate shows it. */
export function tapeLook(album: { id: string; tracks: { key: string }[] }, trackKey: string): DiscLook {
  const index = Math.max(0, album.tracks.findIndex((t) => t.key === trackKey));
  return lookFromShell(tapeColour(album.id, index));
}

/** A track with no cassette (a dropped file, a pasted link): colours from its name, the same every time. */
export function lookForName(name: string): DiscLook {
  const cover = generatedCover(name);
  return { vinyl: cover.bg, label: cover.c1 };
}
