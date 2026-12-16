import type { MusicSource } from '../cloud/source';
import { createLibraryCrate, type CrateProvider, type LibraryCrate, type LibraryDeps } from '../library/library';
import { createLocalProvider, createSourceProvider, type PickedFile } from '../library/providers';
import { createSamplesProvider } from '../library/samples';
import { isAudioFile } from '../cloud/listing';

/** A cloud folder the DJ chose as a crate; remembered across reloads (local folders can't be). */
export interface RememberedCrate {
  sourceId: string;
  path: string;
  name: string;
}

export interface CrateEntry {
  crate: LibraryCrate;
  kind: 'samples' | 'local' | 'cloud';
  /** "Samples", "Local files" or the cloud source's display name, for the deck's fetching status. */
  sourceName: string;
  /** The remembered folder behind a cloud entry, to forget it on remove. */
  folder?: RememberedCrate;
}

export interface CrateRegistryOptions {
  deps: LibraryDeps;
  /** A connected MusicSource for this source id (stored credentials), or null. */
  connect: (sourceId: string) => MusicSource | null;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  /** The built-in Samples crate's provider (tests swap it); added on `start`. */
  samples?: () => CrateProvider;
}

export interface CrateRegistry {
  list(): CrateEntry[];
  get(crateId: string): CrateEntry | undefined;
  subscribe(listener: () => void): () => void;
  /** Adds the Samples crate and restores remembered cloud crates, once. Call when the DJ first browses. */
  start(): void;
  /** Adds a local folder; null when it holds no audio files. Replaces a crate of the same folder. */
  addLocal(files: ArrayLike<PickedFile>): CrateEntry | null;
  /** Adds and remembers a cloud folder; null without credentials for that source. */
  addCloud(folder: RememberedCrate): CrateEntry | null;
  /** Disposes and drops a crate; a cloud crate is also forgotten from storage. False for an unknown id. */
  remove(crateId: string): boolean;
}

export const REMEMBERED_KEY = 'dojo.crates.cloud';

export function loadRemembered(storage: Pick<Storage, 'getItem'>): RememberedCrate[] {
  try {
    const raw: unknown = JSON.parse(storage.getItem(REMEMBERED_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (r): r is RememberedCrate =>
        !!r && typeof r.sourceId === 'string' && typeof r.path === 'string' && typeof r.name === 'string',
    );
  } catch {
    return [];
  }
}

function safeStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  try {
    return localStorage;
  } catch {
    const map = new Map<string, string>();
    return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
  }
}

/** The crates the app knows about, shared by both decks' crate pickers. */
export function createCrateRegistry({
  deps,
  connect,
  storage = safeStorage(),
  samples = createSamplesProvider,
}: CrateRegistryOptions): CrateRegistry {
  const entries: CrateEntry[] = [];
  const listeners = new Set<() => void>();
  let started = false;
  const emit = () => listeners.forEach((l) => l());

  function put(entry: CrateEntry): CrateEntry {
    const i = entries.findIndex((e) => e.crate.id === entry.crate.id);
    if (i >= 0) {
      entries[i].crate.dispose();
      entries[i] = entry;
    } else entries.push(entry);
    emit();
    return entry;
  }

  function cloudEntry(folder: RememberedCrate): CrateEntry | null {
    const source = connect(folder.sourceId);
    if (!source) return null;
    const crate = createLibraryCrate(createSourceProvider(source, folder.path, folder.name), deps);
    return { crate, kind: 'cloud', sourceName: source.descriptor.displayName, folder };
  }

  function remember(folder: RememberedCrate): void {
    const list = loadRemembered(storage).filter((r) => !(r.sourceId === folder.sourceId && r.path === folder.path));
    list.push(folder);
    try {
      storage.setItem(REMEMBERED_KEY, JSON.stringify(list));
    } catch {
      /* storage full or blocked: the crate lasts this session */
    }
  }

  function forget(folder: RememberedCrate): void {
    const list = loadRemembered(storage).filter((r) => !(r.sourceId === folder.sourceId && r.path === folder.path));
    try {
      storage.setItem(REMEMBERED_KEY, JSON.stringify(list));
    } catch {
      /* storage blocked: the crate is gone for this session */
    }
  }

  return {
    list: () => [...entries],
    get: (id) => entries.find((e) => e.crate.id === id),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start() {
      if (started) return;
      started = true;
      // Known tags, BPM and key: nothing downloads until a sample is loaded.
      entries.push({ crate: createLibraryCrate(samples(), deps), kind: 'samples', sourceName: 'Samples' });
      for (const folder of loadRemembered(storage)) {
        const entry = cloudEntry(folder);
        if (entry && !entries.some((e) => e.crate.id === entry.crate.id)) entries.push(entry);
        else entry?.crate.dispose();
      }
      emit();
    },
    addLocal(files) {
      if (!Array.from(files).some((f) => isAudioFile(f.name))) return null;
      const crate = createLibraryCrate(createLocalProvider(files), deps);
      return put({ crate, kind: 'local', sourceName: 'Local files' });
    },
    addCloud(folder) {
      const entry = cloudEntry(folder);
      if (!entry) return null;
      remember(folder);
      return put(entry);
    },
    remove(crateId) {
      const i = entries.findIndex((e) => e.crate.id === crateId);
      if (i < 0) return false;
      const [entry] = entries.splice(i, 1);
      entry.crate.dispose();
      if (entry.kind === 'cloud' && entry.folder) forget(entry.folder);
      emit();
      return true;
    },
  };
}
