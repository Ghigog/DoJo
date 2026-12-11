import { describe, expect, it, vi } from 'vitest';
import { SourceError } from '../source';
import { HELPER_HEADER } from './links';
import { createYouTubeSource, youtubeLinkPath } from './youtube';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('createYouTubeSource', () => {
  it('lists a playlist in order as files, with lengths and the playlist title', async () => {
    const fetch = vi.fn(async () =>
      json({
        title: 'Warm-up',
        entries: [
          { id: 'bbbbbbbbbbb', title: 'Mr. Brightside', duration: 222, channel: 'The Killers - Topic' },
          { id: 'aaaaaaaaaaa', title: 'Kiko Brandt - Another One (Official Video)', duration: null },
        ],
      }),
    );
    const source = createYouTubeSource({ fetch });
    const listing = await source.list('/playlist/PLwarm');
    expect(fetch).toHaveBeenCalledWith('/__yt/list?kind=playlist&id=PLwarm', expect.anything());
    const init = (fetch.mock.calls[0] as unknown[])[1] as RequestInit;
    expect((init.headers as Record<string, string>)[HELPER_HEADER]).toBe('1');
    expect(listing.title).toBe('Warm-up');
    expect(listing.files).toEqual([
      {
        name: 'Mr. Brightside.m4a',
        path: '/playlist/PLwarm/bbbbbbbbbbb',
        size: 0,
        detail: '3:42',
        tags: { title: 'Mr. Brightside', artist: 'The Killers' },
      },
      {
        name: 'Kiko Brandt - Another One (Official Video).m4a',
        path: '/playlist/PLwarm/aaaaaaaaaaa',
        size: 0,
        detail: '',
        tags: { title: 'Another One', artist: 'Kiko Brandt' },
      },
    ]);
  });

  it('hands a playlist over a page at a time as the helper streams it', async () => {
    const lines = [
      { title: 'Warm-up' },
      { entries: [{ id: 'aaaaaaaaaaa', title: 'One', duration: 61 }] },
      { entries: [{ id: 'bbbbbbbbbbb', title: 'Two', duration: 62 }, { id: 'ccccccccccc', title: 'Three', duration: 63 }] },
      { done: true },
    ];
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        const text = lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
        // Split mid-line, as a network read can.
        const bytes = new TextEncoder().encode(text);
        c.enqueue(bytes.slice(0, 40));
        c.enqueue(bytes.slice(40));
        c.close();
      },
    });
    const fetch = vi.fn(async () => new Response(body, { status: 200 }));
    const source = createYouTubeSource({ fetch });
    const pages: [string[], string | undefined][] = [];
    const listing = await source.listEach!('/playlist/PLwarm', (files, title) => pages.push([files.map((f) => f.name), title]));
    expect(fetch).toHaveBeenCalledWith('/__yt/list-stream?id=PLwarm', expect.anything());
    expect(pages).toEqual([
      [['One.m4a'], 'Warm-up'],
      [['Two.m4a', 'Three.m4a'], 'Warm-up'],
    ]);
    expect(listing.title).toBe('Warm-up');
    expect(listing.files.map((f) => f.path)).toEqual([
      '/playlist/PLwarm/aaaaaaaaaaa',
      '/playlist/PLwarm/bbbbbbbbbbb',
      '/playlist/PLwarm/ccccccccccc',
    ]);
  });

  it('stops a streamed playlist on an error line', async () => {
    const text = [{ title: 'Warm-up' }, { entries: [{ id: 'aaaaaaaaaaa', title: 'One', duration: 61 }] }, { error: 'Video unavailable' }]
      .map((l) => JSON.stringify(l))
      .join('\n');
    const source = createYouTubeSource({ fetch: vi.fn(async () => new Response(text, { status: 200 })) });
    const onFiles = vi.fn();
    await expect(source.listEach!('/playlist/PLwarm', onFiles)).rejects.toMatchObject({ message: 'Video unavailable' });
    expect(onFiles).toHaveBeenCalledTimes(1);
  });

  it("passes the helper's error message on", async () => {
    const source = createYouTubeSource({ fetch: async () => json({ error: 'Video unavailable' }, 502) });
    await expect(source.list('/video/aaaaaaaaaaa')).rejects.toEqual(new SourceError('unreachable', 'Video unavailable'));
  });

  it('says to restart the dev server when the helper is missing', async () => {
    const source = createYouTubeSource({ fetch: async () => new Response('<html>', { status: 404 }) });
    await expect(source.connect()).rejects.toThrow("Can't reach the YouTube helper");
  });

  it('downloads a file by its video id with progress', async () => {
    const fetch = vi.fn(
      async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Length': '3', 'Content-Type': 'audio/mp4' } }),
    );
    const progress = vi.fn();
    const blob = await createYouTubeSource({ fetch }).download('/playlist/PLwarm/bbbbbbbbbbb', { onProgress: progress });
    expect(fetch).toHaveBeenCalledWith('/__yt/audio?id=bbbbbbbbbbb', expect.anything());
    expect(blob.size).toBe(3);
    expect(blob.type).toBe('audio/mp4');
    expect(progress).toHaveBeenLastCalledWith(3, 3);
  });
});

describe('youtubeLinkPath', () => {
  it('loads a video directly and browses a playlist', () => {
    expect(youtubeLinkPath('https://youtu.be/dQw4w9WgXcQ')).toEqual({ path: '/video/dQw4w9WgXcQ', direct: true });
    expect(youtubeLinkPath('https://www.youtube.com/playlist?list=PLabc')).toEqual({
      path: '/playlist/PLabc',
      direct: false,
    });
    expect(youtubeLinkPath('nope')).toBeNull();
  });
});
