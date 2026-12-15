import { describe, expect, it, vi } from 'vitest';
import { createFakeSource } from '../ui/source/fake-source';
import { FETCH_AHEAD, createLibraryCrate, scanErrorText, type CrateFile, type CrateProvider } from './library';
import { createLocalProvider, createSourceProvider, pickedFolderName, relativeFolder, type PickedFile } from './providers';
import { TAGS_VERSION, createIdbCache, createMemoryCache, trackIdentity } from './track-cache';
import type { TrackTags } from './tags/tags';

const buffer = (bpm: number) => ({ bpm, duration: 200 }) as unknown as AudioBuffer;

function fakeFile(key: string, opts: { tags?: TrackTags | null; bpm?: number | null; partial?: boolean } = {}): CrateFile {
  const parts = key.split('/');
  const name = parts.pop()!;
  const blob = new Blob([JSON.stringify(opts)]);
  return {
    key,
    name,
    folder: parts.join('/'),
    size: blob.size,
    identity: `id:${key}`,
    ...(opts.partial ? { reader: async () => new Uint8Array() } : {}),
    open: vi.fn(async () => blob),
  };
}

function setup(files: CrateFile[], cache = createMemoryCache()) {
  const provider: CrateProvider = { id: 'p', name: 'Crate', scan: async () => files };
  const readTags = vi.fn(async (read: unknown, size: number): Promise<TrackTags | null> => (read && size < 0 ? {} : null));
  const decode = vi.fn(async (blob: Blob) => {
    const opts = JSON.parse(await blob.text()) as { bpm?: number | null };
    if (opts.bpm === undefined) throw new Error('bad audio');
    return buffer(opts.bpm ?? 0);
  });
  const analyse = vi.fn(async (b: AudioBuffer) => {
    const bpm = (b as unknown as { bpm: number }).bpm;
    return bpm || null;
  });
  const crate = createLibraryCrate(provider, { cache, decode, analyse, readTags, notifyDelay: 0 });
  return { crate, cache, readTags, decode, analyse };
}

describe('createLibraryCrate', () => {
  it('scans, then works out every BPM and caches it', async () => {
    const files = [fakeFile('A/one.mp3', { bpm: 124 }), fakeFile('A/two.mp3', { bpm: null }), fakeFile('B/x.mp3')];
    const { crate, cache } = setup(files);
    expect(crate.state().status).toBe('scanning');
    await crate.idle();
    const state = crate.state();
    expect(state.status).toBe('ready');
    expect(state.reading).toBe(0);
    expect(state.albums.map((a) => a.title)).toEqual(['A', 'B']);
    expect(state.albums[0].tracks.map((t) => t.bpm)).toEqual([124, null]);
    expect(await cache.get('id:A/one.mp3')).toEqual({ tags: null, tagsVersion: TAGS_VERSION, bpm: 124, duration: 200 });
    expect(state.albums[0].tracks[0].duration).toBe(200);
    expect(await cache.get('id:B/x.mp3')).toEqual({ tags: null, tagsVersion: TAGS_VERSION, bpm: null }); // undecodable
  });

  it('fills in folder by folder, each track once its tags are read', async () => {
    const one = fakeFile('A/one.mp3', { bpm: 120, partial: true });
    const two = fakeFile('B/two.mp3', { bpm: 122, partial: true });
    let finish!: () => void;
    const provider: CrateProvider = {
      id: 'p',
      name: 'Crate',
      async scan(_signal, onFound) {
        onFound?.([one]);
        await new Promise<void>((r) => (finish = r));
        onFound?.([two]);
        return [one, two];
      },
    };
    const tagsFor = new Map<string, (t: TrackTags) => void>();
    let calls = 0;
    const readTags = vi.fn(
      () => new Promise<TrackTags | null>((r) => tagsFor.set(calls++ === 0 ? 'one' : 'two', r as (t: TrackTags) => void)),
    );
    const crate = createLibraryCrate(provider, {
      cache: createMemoryCache(),
      decode: async () => buffer(120),
      analyse: async () => 120,
      readTags,
      notifyDelay: 0,
    });
    await vi.waitFor(() => expect(tagsFor.has('one')).toBe(true));
    expect(crate.state()).toMatchObject({ status: 'scanning', listing: true, found: 1, waiting: 1, albums: [] });
    tagsFor.get('one')!({ album: 'First', artist: 'Kiko' });
    await vi.waitFor(() => expect(crate.state().albums.map((a) => a.title)).toEqual(['First']));
    expect(crate.state()).toMatchObject({ listing: true, waiting: 0 });
    finish();
    await vi.waitFor(() => expect(tagsFor.has('two')).toBe(true));
    expect(crate.state()).toMatchObject({ status: 'scanning', listing: false, found: 2, waiting: 1 });
    tagsFor.get('two')!({ album: 'Second', artist: 'Lola' });
    await crate.idle();
    expect(crate.state()).toMatchObject({ status: 'ready', listing: false, found: 2, waiting: 0 });
    expect(crate.state().albums.map((a) => a.title).sort()).toEqual(['First', 'Second']);
  });

  it('lets a track in untagged when its up-front tag read fails', async () => {
    const file = { ...fakeFile('A/one.mp3', { bpm: 120 }), reader: async () => Promise.reject(new Error('offline')) };
    const provider: CrateProvider = { id: 'p', name: 'Crate', scan: async () => [file] };
    const crate = createLibraryCrate(provider, {
      cache: createMemoryCache(),
      decode: async () => buffer(120),
      analyse: async () => 120,
      readTags: async (read) => {
        await read(0, 10);
        return null;
      },
      notifyDelay: 0,
    });
    await crate.idle();
    expect(crate.state()).toMatchObject({ status: 'ready', waiting: 0 });
    expect(crate.state().albums.flatMap((a) => a.tracks.map((t) => t.key))).toEqual(['A/one.mp3']);
  });

  it('uses the cache instead of analysing again', async () => {
    const cache = createMemoryCache();
    await cache.put('id:A/one.mp3', { bpm: 128, tags: { album: 'Saltwater', title: 'One' } });
    const files = [fakeFile('A/one.mp3', { bpm: 90 })];
    const { crate, decode } = setup(files, cache);
    await crate.idle();
    expect(decode).not.toHaveBeenCalled();
    expect(files[0].open).not.toHaveBeenCalled();
    expect(crate.state().albums[0]).toMatchObject({ title: 'Saltwater', kind: 'album' });
    expect(crate.state().albums[0].tracks[0].bpm).toBe(128);
  });

  it('reads tags up front when partial reads are possible, and before BPM otherwise', async () => {
    const files = [fakeFile('a.mp3', { bpm: 120, partial: true }), fakeFile('b.mp3', { bpm: 120 })];
    const { crate, readTags } = setup(files);
    await crate.idle();
    expect(readTags).toHaveBeenCalledTimes(2);
    // The first call reads through the provider's partial reader (wrapped to notice failures).
    await (readTags.mock.calls[0][0] as (o: number, l: number) => Promise<Uint8Array>)(0, 1);
    expect(files[1].open).toHaveBeenCalled();
    expect(files[0].open).toHaveBeenCalledTimes(1); // BPM only
  });

  it('reads cached tags from an older reader again, keeping them on show meanwhile', async () => {
    const cache = createMemoryCache();
    await cache.put('id:a.mp3', { bpm: 128, tags: { album: 'Old', title: 'One' } });
    const files = [fakeFile('a.mp3', { bpm: 128, partial: true })];
    const { crate, readTags } = setup(files, cache);
    readTags.mockResolvedValueOnce({ album: 'Old', title: 'One', genre: 'House' });
    await crate.idle();
    expect(readTags).toHaveBeenCalledTimes(1);
    expect(crate.state().albums[0].tracks[0].source.tags?.genre).toBe('House');
    expect(await cache.get('id:a.mp3')).toMatchObject({ tagsVersion: TAGS_VERSION, tags: { genre: 'House' } });
  });

  it('leaves tags unread when a partial read fails, so the full download reads them', async () => {
    const file = fakeFile('a.mp3', { bpm: 120 });
    file.reader = async () => {
      throw new Error('no range');
    };
    const { crate, readTags } = setup([file]);
    readTags.mockImplementationOnce(async (read) => {
      await (read as (o: number, l: number) => Promise<Uint8Array>)(0, 10).catch(() => undefined);
      return null;
    });
    readTags.mockResolvedValueOnce({ genre: 'Disco' });
    await crate.idle();
    expect(readTags).toHaveBeenCalledTimes(2);
    expect(crate.state().albums[0].tracks[0].source.tags).toEqual({ genre: 'Disco' });
  });

  it('finds a key with the BPM, and later for tracks analysed before keys existed', async () => {
    const cache = createMemoryCache();
    await cache.put('id:old.mp3', { bpm: 128, tags: null, tagsVersion: TAGS_VERSION });
    const files = [fakeFile('new.mp3', { bpm: 120 }), fakeFile('old.mp3', { bpm: 128 }), fakeFile('bad.mp3')];
    const provider: CrateProvider = { id: 'p', name: 'Crate', scan: async () => files };
    const analyse = vi.fn(async () => 120);
    const analyseKey = vi.fn(async () => '8A');
    const decode = vi.fn(async (blob: Blob) => {
      if ((JSON.parse(await blob.text()) as { bpm?: number }).bpm === undefined) throw new Error('bad audio');
      return buffer(1);
    });
    const crate = createLibraryCrate(provider, { cache, decode, analyse, analyseKey, readTags: async () => null, notifyDelay: 0 });
    await crate.idle();
    const keys = Object.fromEntries(crate.state().albums.flatMap((a) => a.tracks).map((t) => [t.key, [t.bpm, t.musicKey]]));
    expect(keys).toEqual({ 'new.mp3': [120, '8A'], 'old.mp3': [128, '8A'], 'bad.mp3': [null, null] });
    expect(analyse).toHaveBeenCalledTimes(1); // the old track's BPM came from the cache
    expect(await cache.get('id:old.mp3')).toMatchObject({ bpm: 128, musicKey: '8A' });
  });

  it("passes a source's hint through to the tracks, without counting it as read tags", async () => {
    const file = { ...fakeFile('v.m4a', { bpm: 120 }), hint: { title: 'Night Shift', artist: 'Lola Ferro' } };
    const { crate, readTags } = setup([file]);
    expect(crate.state().albums).toEqual([]);
    await crate.idle();
    expect(readTags).toHaveBeenCalledTimes(1); // still read from the download
    const [track] = crate.state().albums[0].tracks;
    expect([track.artist, track.title]).toEqual(['Lola Ferro', 'Night Shift']);
    expect(track.source.hint).toEqual(file.hint);
  });

  it('remembers the DJ\'s own genre per track, and clears it', async () => {
    const cache = createMemoryCache();
    const files = [fakeFile('a.mp3', { bpm: 120 }), fakeFile('b.mp3', { bpm: 120 })];
    const { crate } = setup(files, cache);
    await crate.idle();
    await crate.setGenre(['a.mp3', 'b.mp3', 'missing.mp3'], ' Disco ');
    expect(crate.state().albums[0].tracks.map((t) => t.source.genre)).toEqual(['Disco', 'Disco']);
    expect(await cache.get('id:a.mp3')).toMatchObject({ genre: 'Disco' });
    await crate.setGenre(['a.mp3'], null);
    expect(crate.state().albums[0].tracks[0].source.genre).toBeUndefined();
    const again = setup(files, cache).crate;
    await again.idle();
    expect(again.state().albums[0].tracks.map((t) => t.source.genre)).toEqual([undefined, 'Disco']);
  });

  it('analyses focused tracks first', async () => {
    const files = ['1', '2', '3'].map((n) => fakeFile(`${n}.mp3`, { bpm: 100 }));
    const { crate } = setup(files);
    crate.focus(['3.mp3']);
    await crate.idle();
    const order = files.map((f) => (f.open as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0]);
    expect(order[2]).toBeLessThan(order[0]);
  });

  it('downloads the next tracks while one is analysed, but analyses one at a time', async () => {
    const files = ['1', '2', '3', '4', '5'].map((n) => fakeFile(`${n}.mp3`, { bpm: 100 }));
    let open = 0;
    let most = 0;
    for (const f of files) {
      const blob = new Blob([JSON.stringify({ bpm: 100 })]);
      f.open = vi.fn(async () => {
        most = Math.max(most, ++open);
        await new Promise((r) => setTimeout(r, 20));
        open--;
        return blob;
      });
    }
    const { crate, analyse } = setup(files);
    let analysing = 0;
    let mostAnalysing = 0;
    analyse.mockImplementation(async () => {
      mostAnalysing = Math.max(mostAnalysing, ++analysing);
      await new Promise((r) => setTimeout(r, 5));
      analysing--;
      return 100;
    });
    await crate.idle();
    expect(most).toBe(FETCH_AHEAD);
    expect(mostAnalysing).toBe(1);
    expect(crate.state().albums.flatMap((a) => a.tracks.map((t) => t.bpm))).toEqual([100, 100, 100, 100, 100]);
    for (const f of files) expect(f.open).toHaveBeenCalledTimes(1);
  });

  it('drops a track over 15 minutes once its length is known, and keeps it out next time', async () => {
    const long = fakeFile('mix.mp3', { bpm: 120 });
    const short = fakeFile('tune.mp3', { bpm: 120 });
    const cache = createMemoryCache();
    const first = setup([long, short], cache);
    first.decode.mockImplementation(async (blob: Blob) =>
      blob === (await long.open()) ? ({ duration: 76 * 60, bpm: 120 } as unknown as AudioBuffer) : buffer(120),
    );
    await first.crate.idle();
    expect(first.crate.state().albums.flatMap((a) => a.tracks.map((t) => t.key))).toEqual(['tune.mp3']);
    const again = setup([long, short], cache);
    await again.crate.idle();
    expect(again.crate.state().albums.flatMap((a) => a.tracks.map((t) => t.key))).toEqual(['tune.mp3']);
    expect(again.decode).not.toHaveBeenCalled();
  });

  it('marks a track it cannot download as unknown without caching that', async () => {
    const file = fakeFile('x.mp3', { bpm: 100 });
    file.open = vi.fn(async () => {
      throw new Error('offline');
    });
    const { crate, cache } = setup([file]);
    await crate.idle();
    expect(crate.state().albums[0].tracks[0].bpm).toBeNull();
    expect(await cache.get('id:x.mp3')).toBeUndefined();
  });

  it('reports a scan failure in friendly words', async () => {
    const provider: CrateProvider = { id: 'p', name: 'Koofr', scan: async () => Promise.reject(new Error('x')) };
    const crate = createLibraryCrate(provider, { cache: createMemoryCache(), decode: vi.fn(), analyse: vi.fn(), notifyDelay: 0 });
    await crate.idle();
    expect(crate.state()).toMatchObject({ status: 'error', error: scanErrorText('Koofr') });
  });

  it('tells subscribers about changes, and stops after dispose', async () => {
    const { crate } = setup([fakeFile('a.mp3', { bpm: 100 })]);
    const listener = vi.fn();
    crate.subscribe(listener);
    await crate.idle();
    expect(listener).toHaveBeenCalled();
    crate.dispose();
    await expect(crate.open('nope')).rejects.toThrow();
  });
});

describe('providers', () => {
  const file = (path: string, size = 10): PickedFile =>
    Object.assign(new Blob(['x'.repeat(size)]), { name: path.split('/').pop()!, lastModified: 5, webkitRelativePath: path });

  it('local: audio files only, sub-folders relative to the picked folder', async () => {
    const files = [file('Crate/House/a.mp3'), file('Crate/b.flac'), file('Crate/cover.jpg')];
    const provider = createLocalProvider(files);
    expect(provider.name).toBe('Crate');
    const found = await provider.scan(new AbortController().signal);
    expect(found.map((f) => [f.key, f.folder])).toEqual([
      ['Crate/House/a.mp3', 'House'],
      ['Crate/b.flac', ''],
    ]);
    expect(found[0].identity).toBe(trackIdentity('local', 'a.mp3', 10, 5));
    expect(await found[0].open()).toBe(files[0]);
    expect(found[0].reader).toBeTypeOf('function');
  });

  it('local helpers', () => {
    expect(relativeFolder('Crate/A/B/x.mp3')).toBe('A/B');
    expect(relativeFolder('x.mp3')).toBe('');
    expect(pickedFolderName([], 'Fallback')).toBe('Fallback');
  });

  it('cloud: walks sub-folders of the chosen folder', async () => {
    const source = createFakeSource({ email: 'a', password: 'right' });
    const provider = createSourceProvider(source, '/Music', 'Music');
    const found = await provider.scan(new AbortController().signal);
    expect(found.map((f) => [f.name, f.folder])).toEqual([
      ['intro.mp3', ''],
      ['Loop 124.flac', 'House'],
      ['Night Drive.wav', 'House'],
    ]);
    expect(found[1].identity).toBe(trackIdentity('koofr', '/Music/House/Loop 124.flac', 18_500_000));
    expect(found[1].reader).toBeUndefined();
  });

  it('hands a streamed folder to the crate a page at a time', async () => {
    const file = (n: string) => ({ name: `${n}.m4a`, path: `/playlist/PL/${n}`, size: 0 });
    const source = {
      descriptor: { id: 'youtube', displayName: 'YouTube', icon: 'youtube', auth: 'none' },
      connect: async () => undefined,
      list: vi.fn(),
      download: vi.fn(),
      async listEach(_path: string, onFiles: (files: ReturnType<typeof file>[], title?: string) => void) {
        onFiles([file('a')], 'Warm-up');
        onFiles([file('b'), file('c')], 'Warm-up');
        return { title: 'Warm-up', folders: [], files: [file('a'), file('b'), file('c')] };
      },
    } as unknown as Parameters<typeof createSourceProvider>[0];
    const batches: string[][] = [];
    const found = await createSourceProvider(source, '/playlist/PL', 'Warm-up').scan(new AbortController().signal, (fs) =>
      batches.push(fs.map((f) => f.name)),
    );
    expect(batches).toEqual([['a.m4a'], ['b.m4a', 'c.m4a']]);
    expect(found.map((f) => f.name)).toEqual(['a.m4a', 'b.m4a', 'c.m4a']);
    expect(source.list).not.toHaveBeenCalled();
  });

  it("cloud: carries a listing's tags as the file's hint", async () => {
    const source = createFakeSource({ email: 'a', password: 'right' });
    const list = source.list.bind(source);
    source.list = async (path) => {
      const listing = await list(path);
      return { ...listing, files: listing.files.map((f) => ({ ...f, tags: { artist: 'Lola Ferro' } })) };
    };
    const found = await createSourceProvider(source, '/Music', 'Music').scan(new AbortController().signal);
    expect(found.every((f) => f.hint?.artist === 'Lola Ferro')).toBe(true);
  });
});

describe('createIdbCache', () => {
  it('falls back to memory without IndexedDB', async () => {
    const cache = createIdbCache('x', undefined);
    await cache.put('k', { bpm: 120 });
    await cache.put('k', { tags: null });
    expect(await cache.get('k')).toEqual({ bpm: 120, tags: null });
  });
});
