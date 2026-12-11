import type { Band, BailId, ComboId, TrickId } from '../../game/tricks/catalog';

/**
 * Trick, combo and bail icons: Dylan's original die-cut sticker art from his icon sheet
 * ("DoJo tricks" canvas), cut out of the 2x sheet as transparent PNGs in `./icons/`.
 * Pure strings, no DOM, so tests and the demo can use them directly.
 */
export type IconId = TrickId | ComboId | BailId;

type FileId = Exclude<IconId, 'swop' | 'kickflip'> | `swop-${Band}`;

const files = import.meta.glob<string>('./icons/*.png', { eager: true, import: 'default' });
const url = (name: FileId): string => {
  const found = files[`./icons/${name}.png`];
  if (!found) throw new Error(`No icon for ${name}`);
  return found;
};

const img = (name: FileId) =>
  `<img class="dojo-trick-icon" src="${url(name)}" alt="" aria-hidden="true" draggable="false" data-icon="${name}">`;

/** The icon's markup, decorative (aria-hidden). Swop! shows the band it swapped (lows if none). */
export function trickIcon(id: IconId, band?: Band): string[] {
  if (id === 'swop') return [img(`swop-${band ?? 'low'}`)];
  // Kickflip! (The Blend on the icon sheet) wears both its parts.
  if (id === 'kickflip') return [img('raida'), img('swop-high')];
  return [img(id)];
}

export const ICON_IDS: readonly IconId[] = [
  'raida', 'blenda', 'swop', 'drop', 'kat', 'wosha', 'marsta', 'backwud', 'chop', 'scratcha', 'dabbul',
  'kickflip', 'trippul', 'pull-up', 'tea', 'old-skool', 'weeva', 'trabbul', 'kat-froat',
  'minging', 'rank', 'naff', 'narsty',
];
