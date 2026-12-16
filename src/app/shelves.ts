/**
 * What each deck's crate shows: DoJo's own Samples, the Local folder, the Cloud folder or the
 * Stream playlist, one of each, picked with the crate's Samples / Local / Cloud / Stream buttons.
 * A new DJ's crates open on the Samples. Remembered per deck,
 * so the crate reopens on what the DJ used last.
 */
export type Shelf = 'samples' | 'local' | 'cloud' | 'stream';
export type Shelves = Record<'A' | 'B', Shelf>;

export const SHELVES_KEY = 'dojo.shelves';

const SHELVES: readonly Shelf[] = ['samples', 'local', 'cloud', 'stream'];

/** A stored shelf; the older 'library' / { playlist } shape reads as local / stream; none (a new DJ) as samples. */
const parseShelf = (raw: unknown): Shelf => {
  if (typeof raw === 'string' && (SHELVES as string[]).includes(raw)) return raw as Shelf;
  if (raw && typeof raw === 'object' && typeof (raw as { playlist?: unknown }).playlist === 'string') return 'stream';
  if (raw === 'library') return 'local';
  return 'samples';
};

export function loadShelves(storage: Pick<Storage, 'getItem'> | undefined): Shelves {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(SHELVES_KEY) ?? '{}');
    const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    return { A: parseShelf(o.A), B: parseShelf(o.B) };
  } catch {
    return { A: 'samples', B: 'samples' };
  }
}

export function saveShelves(storage: Pick<Storage, 'setItem'> | undefined, shelves: Shelves): void {
  try {
    storage?.setItem(SHELVES_KEY, JSON.stringify(shelves));
  } catch {
    /* storage blocked: the shelves last this session */
  }
}

/** The crate a shelf shows: the newest entry of that kind (there is normally just one), or none. */
export function shelfCrate<T>(entries: T[], shelf: Shelf, kindOf: (entry: T) => Shelf): T | undefined {
  return entries.filter((e) => kindOf(e) === shelf).at(-1);
}

/** Entries of `shelf`'s kind other than the newest: the ones to drop so each button keeps one. */
export function extraCrates<T>(entries: T[], shelf: Shelf, kindOf: (entry: T) => Shelf): T[] {
  return entries.filter((e) => kindOf(e) === shelf).slice(0, -1);
}
