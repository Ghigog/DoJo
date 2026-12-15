/**
 * The record's colours, from the track's sleeve in the crate: the vinyl is the sleeve's colour and
 * the label the colour of the disc printed on it. Album art is matched to the nearest of the
 * generated covers' colours, so a record always stays in the paper-cutout palette.
 */
import { COVER_PALETTE, generatedCover, type GeneratedCover } from '../../library/cover';

export interface DiscLook {
  /** Token names (`--color-…`). */
  vinyl: string;
  label: string;
}

/** Vinyls light enough that card-coloured grooves wouldn't show: they get ink grooves. */
const LIGHT = new Set(['--color-card', '--color-tool-volume', '--color-ground']);

export const isLightVinyl = (look: DiscLook): boolean => LIGHT.has(look.vinyl);

export function lookFromCover(cover: GeneratedCover): DiscLook {
  return { vinyl: cover.bg, label: cover.c1 };
}

/** A track with no sleeve (a dropped file, a pasted link): colours from its name, the same every time. */
export function lookForName(name: string): DiscLook {
  return lookFromCover(generatedCover(name));
}

type Rgb = [number, number, number];

/** `#rrggbb` → RGB, or null. */
export function parseHex(text: string): Rgb | null {
  const m = /^#([0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * The two palette colours that cover most of `pixels` (RGBA bytes): the commonest is the vinyl,
 * the next the label. Each pixel counts for its nearest palette colour; see-through ones don't count.
 */
export function lookFromPixels(pixels: Uint8ClampedArray, palette: { name: string; rgb: Rgb }[]): DiscLook | null {
  if (palette.length < 2) return null;
  const counts = new Array<number>(palette.length).fill(0);
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    let best = 0;
    let bestD = Infinity;
    for (let p = 0; p < palette.length; p++) {
      const [r, g, b] = palette[p].rgb;
      const d = (pixels[i] - r) ** 2 + (pixels[i + 1] - g) ** 2 + (pixels[i + 2] - b) ** 2;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    counts[best]++;
  }
  const order = counts.map((n, i) => [n, i] as const).sort((a, b) => b[0] - a[0]);
  if (order[0][0] === 0) return null;
  return { vinyl: palette[order[0][1]].name, label: palette[order[1][1]].name };
}

/** Sample size for art: enough for the main colours, cheap to read. */
const ART_SIZE = 24;

/** The record's colours from album art; null where the art can't be read (then use the generated cover). */
export async function lookFromArt(art: Blob, root: Element = document.documentElement): Promise<DiscLook | null> {
  try {
    if (typeof createImageBitmap !== 'function') return null;
    const styles = getComputedStyle(root);
    const palette = COVER_PALETTE.flatMap((name) => {
      const rgb = parseHex(styles.getPropertyValue(name));
      return rgb ? [{ name, rgb }] : [];
    });
    const bitmap = await createImageBitmap(art, { resizeWidth: ART_SIZE, resizeHeight: ART_SIZE });
    const canvas = document.createElement('canvas');
    canvas.width = ART_SIZE;
    canvas.height = ART_SIZE;
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.drawImage(bitmap, 0, 0);
    bitmap.close();
    return lookFromPixels(g.getImageData(0, 0, ART_SIZE, ART_SIZE).data, palette);
  } catch {
    return null;
  }
}

/** The record for a track picked from a crate: its album's art, else the album's generated cover. */
export function sleeveLook(album: { generated: GeneratedCover; cover?: { data: Uint8Array; mime: string } }): DiscLook | Promise<DiscLook> {
  const fallback = lookFromCover(album.generated);
  if (!album.cover) return fallback;
  const art = new Blob([album.cover.data as Uint8Array<ArrayBuffer>], { type: album.cover.mime });
  return lookFromArt(art).then((look) => look ?? fallback);
}
