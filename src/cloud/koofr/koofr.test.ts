import { describe, expect, it, vi } from 'vitest';
import { createKoofrClient, createKoofrSource } from './koofr';
import { AUTH_ERROR_MESSAGE, SourceError, type MusicSource } from '../source';

const credentials = { email: 'dj@example.com', password: 'hunter2-é' };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const client = (f: typeof fetch) => createKoofrClient({ fetch: f, credentials });

describe('koofr client', () => {
  it('rejects 401 with an auth SourceError that leaks no credentials', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response('', { status: 401 }));
    const err = await client(f as unknown as typeof fetch).listMounts().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SourceError);
    expect((err as SourceError).kind).toBe('auth');
    expect((err as SourceError).message).toBe(AUTH_ERROR_MESSAGE);
    expect((err as SourceError).message).not.toContain('dj@example.com');
    expect((err as SourceError).message).not.toContain('hunter2');
    expect(f.mock.calls[0]![0]).toBe('/koofr/api/v2/mounts');
  });

  it('maps 403 to auth; 404, 5xx and network failure to unreachable', async () => {
    const kind = async (f: typeof fetch) => ((await client(f).listMounts().catch((e: unknown) => e)) as SourceError).kind;
    expect(await kind((async () => new Response('', { status: 403 })) as typeof fetch)).toBe('auth');
    expect(await kind((async () => new Response('', { status: 404 })) as typeof fetch)).toBe('unreachable');
    expect(await kind((async () => new Response('', { status: 502 })) as typeof fetch)).toBe('unreachable');
    expect(await kind((async () => { throw new TypeError('x'); }) as typeof fetch)).toBe('unreachable');
  });

  it('sends Basic auth from UTF-8 bytes', async () => {
    const f = vi.fn<typeof fetch>(async () => json({ mounts: [{ id: 'm1', name: 'Koofr', extra: 1 }] }));
    const mounts = await client(f as unknown as typeof fetch).listMounts();
    expect(mounts).toEqual([{ id: 'm1', name: 'Koofr' }]);
    const header = (f.mock.calls[0]![1]!.headers as Record<string, string>).Authorization!;
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(header.replace('Basic ', '')), (c) => c.charCodeAt(0)));
    expect(decoded).toBe('dj@example.com:hunter2-é');
  });

  it('lists a folder: folders first, audio only', async () => {
    const f = vi.fn<typeof fetch>(async () =>
      json({
        files: [
          { name: 'b.MP3', type: 'file', size: 5 },
          { name: 'notes.txt', type: 'file', size: 1 },
          { name: 'Sets', type: 'dir' },
          { name: 'a.flac', type: 'file', size: 9 },
          { name: 'cover.jpg', type: 'file', size: 2 },
          { name: 'Archive', type: 'dir' },
        ],
      }),
    );
    const listing = await client(f as unknown as typeof fetch).list('m1', '/Music');
    expect(f.mock.calls[0]![0]).toBe('/koofr/api/v2/mounts/m1/files/list?path=%2FMusic');
    expect(listing.folders.map((x) => x.name)).toEqual(['Archive', 'Sets']);
    expect(listing.files.map((x) => x.name)).toEqual(['a.flac', 'b.MP3']);
    expect(listing.files[0]!.path).toBe('/Music/a.flac');
  });

  it('downloads with rising progress and resolves a Blob', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < 4; i++) c.enqueue(new Uint8Array(250));
        c.close();
      },
    });
    const f = vi.fn<typeof fetch>(async () => new Response(stream, { headers: { 'Content-Length': '1000' } }));
    const seen: [number, number | null][] = [];
    const blob = await client(f as unknown as typeof fetch).download('m1', '/a b.mp3', {
      onProgress: (l, t) => seen.push([l, t]),
    });
    expect(f.mock.calls[0]![0]).toBe('/koofr/content/api/v2/mounts/m1/files/get?path=%2Fa%20b.mp3');
    expect(seen).toEqual([[250, 1000], [500, 1000], [750, 1000], [1000, 1000]]);
    expect(blob.size).toBe(1000);
  });

  it('reports unknown total without Content-Length', async () => {
    const f = async () => new Response(new Uint8Array(10));
    const seen: (number | null)[] = [];
    await client(f as unknown as typeof fetch).download('m', '/a.mp3', { onProgress: (_l, t) => seen.push(t) });
    expect(seen.every((t) => t === null)).toBe(true);
  });

  it('reads a byte range with a Range header and refuses a server that ignores it', async () => {
    const f = vi.fn<typeof fetch>(async () => new Response(new Uint8Array([1, 2, 3]), { status: 206 }));
    const bytes = await client(f as unknown as typeof fetch).readRange('m1', '/a.mp3', 10, 3);
    expect(Array.from(bytes)).toEqual([1, 2, 3]);
    expect(f.mock.calls[0]![0]).toBe('/koofr/content/api/v2/mounts/m1/files/get?path=%2Fa.mp3');
    expect((f.mock.calls[0]![1]!.headers as Record<string, string>).Range).toBe('bytes=10-12');

    let aborted = false;
    const whole = vi.fn<typeof fetch>(async (_u, init) => {
      init!.signal!.addEventListener('abort', () => (aborted = true));
      return new Response(new Uint8Array(1000), { status: 200 });
    });
    const err = await client(whole as unknown as typeof fetch).readRange('m1', '/a.mp3', 0, 10).catch((e: unknown) => e);
    expect((err as SourceError).kind).toBe('unreachable');
    expect(aborted).toBe(true);
  });
});

describe('koofr source', () => {
  it('satisfies the MusicSource port and maps mount paths', async () => {
    const f = vi.fn<typeof fetch>(async (u) =>
      String(u).endsWith('/mounts') ? json({ mounts: [{ id: 'm1', name: 'Koofr' }] }) : json({ files: [{ name: 'x.wav', type: 'file', size: 3 }] }),
    );
    const source: MusicSource = createKoofrSource({ fetch: f as unknown as typeof fetch, credentials });
    expect(source.descriptor).toMatchObject({ id: 'koofr', displayName: 'Koofr', auth: 'app-password' });
    await source.connect();
    expect((await source.list('/')).folders).toEqual([{ name: 'Koofr', path: '/m1' }]);
    expect((await source.list('/m1/Music')).files[0]!.path).toBe('/m1/Music/x.wav');
  });
});
