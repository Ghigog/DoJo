import type { TrackTags } from './tags/tags';

/** What the library remembers about one file, keyed by its identity. */
export interface CachedTrack {
  /** Analysed BPM; null when analysis found none. */
  bpm?: number | null;
  /** Tags as read; null when the file has none. */
  tags?: TrackTags | null;
  /** Length in seconds. */
  duration?: number;
  /** Musical key as a Camelot code ("8A"); null when analysis found none. */
  musicKey?: string | null;
  /** Which tag reader wrote `tags` (see TAGS_VERSION); older tags are read again. */
  tagsVersion?: number;
  /** The DJ's own genre for this track; null clears it back to the tags'. */
  genre?: string | null;
}

/** Bump when the tag reader learns a new field, so cached tags are read again (2: genre). */
export const TAGS_VERSION = 2;

export interface TrackCache {
  get(identity: string): Promise<CachedTrack | undefined>;
  /** Merges `value` into what is stored. */
  put(identity: string, value: CachedTrack): Promise<void>;
}

/**
 * A file's identity for the cache: the source, its id there (a path, or a name
 * for local files so a moved folder still hits), size and modification time.
 */
export function trackIdentity(source: string, id: string, size: number, modified?: number): string {
  return `${source}|${id}|${size}|${modified ?? ''}`;
}

export function createMemoryCache(): TrackCache {
  const map = new Map<string, CachedTrack>();
  return {
    async get(identity) {
      return map.get(identity);
    },
    async put(identity, value) {
      map.set(identity, { ...map.get(identity), ...value });
    },
  };
}

const STORE = 'tracks';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * The cache in IndexedDB, so BPM and tags survive reloads. Falls back to memory
 * when IndexedDB is missing or refuses (private windows, blocked storage).
 */
export function createIdbCache(dbName = 'dojo-library', idb: IDBFactory | undefined = globalThis.indexedDB): TrackCache {
  const memory = createMemoryCache();
  if (!idb) return memory;
  let dbPromise: Promise<IDBDatabase | null> | null = null;
  const open = () =>
    (dbPromise ??= new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = idb.open(dbName, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));

  return {
    async get(identity) {
      const db = await open();
      if (!db) return memory.get(identity);
      try {
        return (await request(db.transaction(STORE).objectStore(STORE).get(identity))) as CachedTrack | undefined;
      } catch {
        return memory.get(identity);
      }
    },
    async put(identity, value) {
      await memory.put(identity, value);
      const db = await open();
      if (!db) return;
      // Read and write in callbacks so both run inside the one transaction.
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE, 'readwrite');
          const store = tx.objectStore(STORE);
          const read = store.get(identity);
          read.onsuccess = () => store.put({ ...(read.result as CachedTrack | undefined), ...value }, identity);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve(); // storage full or blocked: the memory copy still serves this session
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    },
  };
}
