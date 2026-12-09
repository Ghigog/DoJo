/**
 * What each deck's crate holds: the library (local and cloud folders, together) or one stream
 * playlist on its own. Remembered per deck, so the crate reopens on what the DJ used last.
 */
export type Shelf = 'library' | { playlist: string };
export type Shelves = Record<'A' | 'B', Shelf>;

export const SHELVES_KEY = 'dojo.shelves';

const parseShelf = (raw: unknown): Shelf =>
  raw && typeof raw === 'object' && typeof (raw as { playlist?: unknown }).playlist === 'string'
    ? { playlist: (raw as { playlist: string }).playlist }
    : 'library';

export function loadShelves(storage: Pick<Storage, 'getItem'> | undefined): Shelves {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(SHELVES_KEY) ?? '{}');
    const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    return { A: parseShelf(o.A), B: parseShelf(o.B) };
  } catch {
    return { A: 'library', B: 'library' };
  }
}

export function saveShelves(storage: Pick<Storage, 'setItem'> | undefined, shelves: Shelves): void {
  try {
    storage?.setItem(SHELVES_KEY, JSON.stringify(shelves));
  } catch {
    /* storage blocked: the shelves last this session */
  }
}

/**
 * The crates a shelf shows: its playlist alone, or every non-stream crate. A playlist that is
 * not there (not restored yet, or removed) shows the library instead.
 */
export function shelfCrates<T extends { crate: { id: string } }>(
  entries: T[],
  shelf: Shelf,
  isPlaylist: (entry: T) => boolean,
): T[] {
  if (shelf !== 'library') {
    const own = entries.find((e) => e.crate.id === shelf.playlist && isPlaylist(e));
    if (own) return [own];
  }
  return entries.filter((e) => !isPlaylist(e));
}

/** True when the shelf shows a playlist that is present in `entries`. */
export function onPlaylist<T extends { crate: { id: string } }>(
  entries: T[],
  shelf: Shelf,
  isPlaylist: (entry: T) => boolean,
): boolean {
  return shelf !== 'library' && entries.some((e) => e.crate.id === shelf.playlist && isPlaylist(e));
}
