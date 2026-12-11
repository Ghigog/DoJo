import { groupAlbums, type Album, type ScannedTrack } from './albums';
import { blobReader, readTags as defaultReadTags, type RangeReader, type TrackTags } from './tags/tags';
import { TAGS_VERSION, type TrackCache } from './track-cache';

/** One audio file a crate provider found. */
export interface CrateFile {
  /** Stable key inside the crate (its path). */
  key: string;
  name: string;
  /** Folder path relative to the crate root, '' for the root. */
  folder: string;
  size: number;
  /** Cache identity, see `trackIdentity`. */
  identity: string;
  /** What the source knows without reading the file (a video's artist and title); real tags win. */
  hint?: TrackTags;
  /** Cheap partial reads, when the provider has them (local files); tags are read up front then. */
  reader?: RangeReader;
  /** The whole file, for analysis and for loading into a deck. */
  open(options?: { signal?: AbortSignal; onProgress?: (loaded: number, total: number | null) => void }): Promise<Blob>;
}

/** A folder of tracks, local or cloud. */
export interface CrateProvider {
  id: string;
  /** Shown on folder cards for the crate's root, and in messages. */
  name: string;
  /** Lists every audio file in the crate, sub-folders included. */
  scan(signal: AbortSignal): Promise<CrateFile[]>;
}

export interface LibraryDeps {
  cache: TrackCache;
  decode(blob: Blob): Promise<AudioBuffer>;
  analyse(buffer: AudioBuffer): Promise<number | null>;
  /** Musical key as a Camelot code; when set, tracks get a key alongside their BPM. */
  analyseKey?(buffer: AudioBuffer): Promise<string | null>;
  readTags?: typeof defaultReadTags;
  /** How long updates are batched before subscribers hear of them (ms). */
  notifyDelay?: number;
}

export type CrateStatus = 'scanning' | 'ready' | 'error';

export interface CrateState {
  status: CrateStatus;
  /** Friendly error text when `status` is 'error'. */
  error?: string;
  albums: Album[];
  /** Tracks whose BPM is still being worked out. */
  reading: number;
  /** Still walking the source for files (more may be found). */
  listing?: boolean;
  /** Audio files found so far. */
  found?: number;
  /** Files found but not in `albums` yet (their tags are still being read). */
  waiting?: number;
}

/** A crate as the crate UI sees it: albums that fill in (tags, BPM) in the background. */
export interface LibraryCrate {
  id: string;
  name: string;
  state(): CrateState;
  subscribe(listener: () => void): () => void;
  /** The whole file for a track key. */
  open(key: string, options?: Parameters<CrateFile['open']>[0]): Promise<Blob>;
  /** Analyse these tracks next (the album that was just pulled out). */
  focus(keys: string[]): void;
  /** Sets the DJ's own genre on these tracks (remembered locally); null goes back to the tags'. */
  setGenre(keys: string[], genre: string | null): Promise<void>;
  /** Resolves when the background work is done (tests, demos). */
  idle(): Promise<void>;
  dispose(): void;
}

export const scanErrorText = (name: string) => `Couldn't read ${name}. Check it's still there and try again.`;

/**
 * Builds a crate's library in the background: scans the provider, applies what
 * the cache knows, reads tags (up front when the provider allows partial reads),
 * then works out each track's BPM one at a time and stores it locally.
 */
export function createLibraryCrate(provider: CrateProvider, deps: LibraryDeps): LibraryCrate {
  const { cache, decode, analyse, analyseKey, readTags = defaultReadTags, notifyDelay = 250 } = deps;
  const abort = new AbortController();
  const listeners = new Set<() => void>();
  const files = new Map<string, CrateFile>();
  const tracks = new Map<string, ScannedTrack>();
  let status: CrateStatus = 'scanning';
  let error: string | undefined;
  let albums: Album[] = [];
  let dirty = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let priority: string[] = [];
  /** Tracks whose cached tags came from an older reader: shown, but read again. */
  const stale = new Set<string>();

  function changed(): void {
    dirty = true;
    if (timer !== null || abort.signal.aborted) return;
    timer = setTimeout(() => {
      timer = null;
      for (const l of [...listeners]) l();
    }, notifyDelay);
  }

  function state(): CrateState {
    if (dirty) {
      albums = groupAlbums([...tracks.values()], provider.name);
      dirty = false;
    }
    let reading = 0;
    for (const t of tracks.values()) if (t.bpm === undefined) reading++;
    return { status, ...(error ? { error } : {}), albums, reading };
  }

  function update(key: string, patch: Partial<ScannedTrack>): void {
    const t = tracks.get(key);
    if (!t) return;
    // A fresh object, so albums from an earlier state() stay as they were.
    tracks.set(key, { ...t, ...patch });
    changed();
  }

  /** BPM still to find, or a key (tracks analysed before keys existed get one later). */
  const needsBpm = (t: ScannedTrack | undefined) => !!t && t.bpm === undefined;
  const needsKey = (t: ScannedTrack | undefined) => !!t && !!analyseKey && t.musicKey === undefined;

  function nextToAnalyse(): CrateFile | undefined {
    while (priority.length) {
      const key = priority.shift()!;
      const t = tracks.get(key);
      if (needsBpm(t) || needsKey(t)) return files.get(key);
    }
    // Missing BPMs first: they matter more than keys and are what the chips wait on.
    for (const t of tracks.values()) if (needsBpm(t)) return files.get(t.key);
    for (const t of tracks.values()) if (needsKey(t)) return files.get(t.key);
    return undefined;
  }

  async function analyseFile(file: CrateFile): Promise<void> {
    let blob: Blob;
    try {
      blob = await file.open({ signal: abort.signal });
    } catch {
      // Unreachable right now: show no BPM (or key) this session, but don't remember that.
      const t = tracks.get(file.key);
      update(file.key, { ...(needsBpm(t) ? { bpm: null } : {}), ...(needsKey(t) ? { musicKey: null } : {}) });
      return;
    }
    if (tracks.get(file.key)?.tags === undefined || stale.has(file.key)) {
      const tags = await readTags(blobReader(blob), blob.size);
      stale.delete(file.key);
      update(file.key, { tags });
      await cache.put(file.identity, { tags, tagsVersion: TAGS_VERSION });
    }
    const before = tracks.get(file.key);
    const wantBpm = needsBpm(before);
    const wantKey = needsKey(before);
    const found: { bpm?: number | null; duration?: number; musicKey?: string | null } = {};
    if (wantBpm) found.bpm = null;
    if (wantKey) found.musicKey = null;
    try {
      const buffer = await decode(blob);
      if (Number.isFinite(buffer.duration)) found.duration = buffer.duration;
      if (wantBpm) found.bpm = await analyse(buffer);
      if (wantKey) found.musicKey = await analyseKey!(buffer);
    } catch {
      /* not decodable: no BPM, no key */
    }
    if (abort.signal.aborted) return;
    update(file.key, found);
    await cache.put(file.identity, found);
  }

  async function run(): Promise<void> {
    try {
      const found = await provider.scan(abort.signal);
      for (const f of found) {
        files.set(f.key, f);
        tracks.set(f.key, { key: f.key, name: f.name, folder: f.folder, ...(f.hint ? { hint: f.hint } : {}) });
      }
    } catch {
      if (abort.signal.aborted) return;
      status = 'error';
      error = scanErrorText(provider.name);
      changed();
      return;
    }

    // What the cache already knows.
    await Promise.all(
      [...files.values()].map(async (f) => {
        const hit = await cache.get(f.identity).catch(() => undefined);
        if (!hit) return;
        const patch: Partial<ScannedTrack> = {};
        if (hit.tags !== undefined) {
          patch.tags = hit.tags;
          if (hit.tagsVersion !== TAGS_VERSION) stale.add(f.key);
        }
        if (typeof hit.genre === 'string' && hit.genre) patch.genre = hit.genre;
        if (hit.bpm !== undefined) patch.bpm = hit.bpm;
        if (hit.duration !== undefined) patch.duration = hit.duration;
        if (hit.musicKey !== undefined) patch.musicKey = hit.musicKey;
        update(f.key, patch);
      }),
    );

    // Tags up front where partial reads are cheap, a few files at a time.
    const needTags = [...files.values()].filter(
      (f) => f.reader && (tracks.get(f.key)?.tags === undefined || stale.has(f.key)),
    );
    await pool(needTags, 4, async (f) => {
      if (abort.signal.aborted) return;
      // A read that fails (network, no range support) says nothing about the tags: leave them for the full download.
      let failed = false;
      const reader: RangeReader = (offset, length) =>
        f.reader!(offset, length).catch((err: unknown) => {
          failed = true;
          throw err;
        });
      const tags = await readTags(reader, f.size);
      if (failed || abort.signal.aborted) return;
      stale.delete(f.key);
      update(f.key, { tags });
      await cache.put(f.identity, { tags, tagsVersion: TAGS_VERSION });
    });
    if (abort.signal.aborted) return;
    status = 'ready';
    changed();

    // BPM, one track at a time.
    for (let file = nextToAnalyse(); file && !abort.signal.aborted; file = nextToAnalyse()) {
      await analyseFile(file);
    }
  }

  const done = run();

  return {
    id: provider.id,
    name: provider.name,
    state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open(key, options) {
      const f = files.get(key);
      if (!f) return Promise.reject(new Error(`No track ${key}`));
      return f.open(options);
    },
    focus(keys) {
      priority = [...keys];
    },
    async setGenre(keys, genre) {
      const value = genre?.trim() || null;
      await Promise.all(
        keys.map(async (key) => {
          const f = files.get(key);
          if (!f) return;
          const t = tracks.get(key)!;
          const { genre: _old, ...rest } = t;
          void _old;
          tracks.set(key, value ? { ...rest, genre: value } : rest);
          changed();
          await cache.put(f.identity, { genre: value });
        }),
      );
    },
    async idle() {
      await done;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
        for (const l of [...listeners]) l();
      }
    },
    dispose() {
      abort.abort();
      if (timer !== null) clearTimeout(timer);
      listeners.clear();
    },
  };
}

async function pool<T>(items: T[], size: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await work(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
}
