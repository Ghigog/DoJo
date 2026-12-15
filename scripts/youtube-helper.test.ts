// @vitest-environment node
import { chmodSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  contentTypeFor,
  createYouTubeHelper,
  errorFromStderr,
  BOT_CHECK_PAUSE_MS,
  HelperError,
  isAllowedRequest,
  isBotCheck,
  listingFromInfo,
  BACKGROUND_DOWNLOADS,
  mixFromData,
  mixFromWatchPage,
  mixSeed,
  playlistFromPage,
  scriptJson,
} from './youtube-helper';

/** No YouTube from the tests: every page read fails, so yt-dlp (the stand-in) lists. */
const offline = async () => new Response('', { status: 404 });

/** A watch page as YouTube serves it: the Mix in ytInitialData's side panel. */
function watchPageHtml(ids: string[]): string {
  const data = {
    contents: {
      twoColumnWatchNextResults: {
        playlist: {
          playlist: {
            title: 'Mix – One',
            contents: [
              ...ids.map((id, i) => ({
                playlistPanelVideoRenderer: {
                  videoId: id,
                  title: { simpleText: i ? `Track {${i}} "x"` : 'One' },
                  lengthText: { simpleText: '3:05' },
                  shortBylineText: { runs: [{ text: 'Kiko Brandt' }] },
                },
              })),
              { playlistPanelVideoRenderer: { videoId: 'ddddddddddd', title: { runs: [{ text: 'Gone' }] }, unplayableText: { simpleText: 'Video unavailable' } } },
              { automixPreviewVideoRenderer: {} },
            ],
          },
        },
      },
    },
  };
  return `<html><script>var ytcfg = {"a": "}"};</script><script>var ytInitialData = ${JSON.stringify(data)};</script></html>`;
}

/** A /playlist page as YouTube serves it (2026): lockupViewModel items, a continuation when there's more. */
function playlistPageHtml(ids: string[], more = false): string {
  const lockup = (id: string, i: number) => ({
    lockupViewModel: {
      contentId: id,
      contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
      contentImage: {
        thumbnailViewModel: {
          overlays: [{ thumbnailBottomOverlayViewModel: { badges: [{ thumbnailBadgeViewModel: { text: '3:55' } }] } }],
        },
      },
      metadata: {
        lockupMetadataViewModel: {
          title: { content: i ? `Track ${i}` : 'Limb By Limb' },
          metadata: {
            contentMetadataViewModel: {
              metadataRows: [{ metadataParts: [{ text: { content: 'Cutty Ranks - Topic' } }] }, { metadataParts: [{ text: { content: '15M' } }] }],
            },
          },
        },
      },
    },
  });
  const data = {
    contents: {
      twoColumnBrowseResultsRenderer: {
        tabs: [
          {
            tabRenderer: {
              content: {
                sectionListRenderer: {
                  contents: [
                    {
                      itemSectionRenderer: {
                        contents: [
                          ...ids.map(lockup),
                          ...(more ? [{ continuationItemViewModel: { continuationCommand: { token: 'x' } } }] : []),
                        ],
                      },
                    },
                  ],
                },
              },
            },
          },
        ],
      },
    },
    metadata: { playlistMetadataRenderer: { title: 'Jamaica Reggaeton' } },
  };
  return `<html><script>var ytInitialData = ${JSON.stringify(data)};</script></html>`;
}

/** A stand-in yt-dlp: answers --version, -J and downloads, and counts downloads. */
function fakeYtDlp(dir: string): string {
  const bin = join(dir, 'yt-dlp');
  writeFileSync(
    bin,
    `#!/bin/sh
case " $* " in  # spaced, so a temp folder name such as .tmp-…-Jx2 is not taken for -J
  *--version*) echo 2026.12.06 ;;
  *" -j "*list=RDaaaaaaaaaaa*) sleep 0.3; echo '{"id":"aaaaaaaaaaa","title":"One","duration":61,"playlist_title":"Mix - One"}'; echo '{"id":"ccccccccccc","title":"Three","duration":63,"playlist_title":"Mix - One"}' ;;
  *" -j "*--flat-playlist*) echo "$*" >> "${dir}/args.log"; echo '{"id":"aaaaaaaaaaa","title":"One","duration":61,"playlist_title":"Warm-up"}'; echo '{"id":"bbbbbbbbbbb","title":"[Deleted video]","playlist_title":"Warm-up"}'; echo '{"id":"ccccccccccc","title":"Three","duration":63,"playlist_title":"Warm-up"}' ;;
  *--flat-playlist*) echo "$*" >> "${dir}/args.log"; echo '{"title":"Warm-up","entries":[{"id":"aaaaaaaaaaa","title":"One","duration":61},{"id":"bbbbbbbbbbb","title":"[Deleted video]"}]}' ;;
  *" -J "*xxxxxxxxxxx*) echo 'ERROR: [youtube] xxxxxxxxxxx: Video unavailable' >&2; exit 1 ;;
  *" -J "*) echo '{"id":"aaaaaaaaaaa","title":"One","duration":61}' ;;
  *)
    out=""; prev=""
    for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done
    echo download >> "${dir}/downloads.log"
    printf 'm4adata' > "$(echo "$out" | sed 's/%(ext)s/m4a/')" ;;
esac
`,
  );
  chmodSync(bin, 0o755);
  return bin;
}

describe('pure helpers', () => {
  it('lets only same-origin GETs with the header through', () => {
    expect(isAllowedRequest('GET', { 'x-dojo-youtube': '1', 'sec-fetch-site': 'same-origin' })).toBe(true);
    expect(isAllowedRequest('GET', { 'x-dojo-youtube': '1' })).toBe(true);
    expect(isAllowedRequest('GET', {})).toBe(false);
    expect(isAllowedRequest('GET', { 'x-dojo-youtube': '1', 'sec-fetch-site': 'cross-site' })).toBe(false);
    expect(isAllowedRequest('POST', { 'x-dojo-youtube': '1' })).toBe(false);
  });

  it('keeps the artist and channel yt-dlp knows', () => {
    const listing = listingFromInfo({
      title: 'Mix',
      entries: [{ id: 'aaaaaaaaaaa', title: 'Ok', duration: 10, channel: 'Lola Ferro - Topic', artist: ' ', creator: 'Lola Ferro' }],
    });
    expect(listing.entries).toEqual([{ id: 'aaaaaaaaaaa', title: 'Ok', duration: 10, artist: 'Lola Ferro', channel: 'Lola Ferro - Topic' }]);
  });

  it('drops private, deleted, live and over-15-minute entries from a playlist', () => {
    const listing = listingFromInfo({
      title: 'Mix',
      entries: [
        { id: 'aaaaaaaaaaa', title: 'Ok', duration: 10 },
        { id: 'bbbbbbbbbbb', title: '[Private video]' },
        { id: 'ccccccccccc', title: 'Now live', live_status: 'is_live' },
        { id: 'bad', title: 'Bad id' },
        { id: 'ddddddddddd', title: 'Hour-long mix', duration: 76 * 60 },
        { id: 'eeeeeeeeeee', title: 'Just in', duration: 15 * 60 },
      ],
    });
    expect(listing).toEqual({
      title: 'Mix',
      entries: [
        { id: 'aaaaaaaaaaa', title: 'Ok', duration: 10 },
        { id: 'eeeeeeeeeee', title: 'Just in', duration: 900 },
      ],
    });
  });

  it('refuses a live video', () => {
    expect(() => listingFromInfo({ id: 'aaaaaaaaaaa', title: 'Live', is_live: true })).toThrow(HelperError);
  });

  it("keeps yt-dlp's reason from its last error line", () => {
    expect(errorFromStderr('WARNING: x\nERROR: [youtube] abcdefghijk: Video unavailable\n')).toBe('Video unavailable');
    expect(errorFromStderr('')).toContain('yt-dlp -U');
  });

  it('finds a Mix seed video, and none in other playlists', () => {
    expect(mixSeed('RD14e_Z0v-n_8')).toBe('14e_Z0v-n_8');
    expect(mixSeed('RDAMVM14e_Z0v-n_8')).toBe('14e_Z0v-n_8');
    expect(mixSeed('PLwarm')).toBeNull();
  });

  it("reads a Mix from its watch page's ytInitialData", () => {
    expect(scriptJson('x = 1; ytInitialData = {"a":"}{\\"","b":{"c":[1]}};</script>', 'ytInitialData')).toEqual({ a: '}{"', b: { c: [1] } });
    expect(scriptJson('<html></html>', 'ytInitialData')).toBeNull();
    expect(scriptJson('<script>window["ytInitialData"] = {"a":1};</script>', 'ytInitialData')).toEqual({ a: 1 });
    const mix = mixFromWatchPage(watchPageHtml(['aaaaaaaaaaa', 'bbbbbbbbbbb']));
    expect(mix).toEqual({
      title: 'Mix – One',
      entries: [
        { id: 'aaaaaaaaaaa', title: 'One', duration: 185, channel: 'Kiko Brandt' },
        { id: 'bbbbbbbbbbb', title: 'Track {1} "x"', duration: 185, channel: 'Kiko Brandt' },
      ],
    });
    expect(mixFromWatchPage('<html>no data</html>')).toBeNull();
  });

  it('reads a Mix item under another renderer name by its video id', () => {
    const data = {
      contents: {
        twoColumnWatchNextResults: {
          playlist: {
            playlist: {
              title: 'Mix – One',
              contents: [
                { someNewVideoRenderer: { inner: { videoId: 'aaaaaaaaaaa', title: { runs: [{ text: 'One' }] } } } },
                { automixPreviewVideoRenderer: { content: { videoId: 'zzzzzzzzzzz' } } },
              ],
            },
          },
        },
      },
    };
    expect(mixFromData(data)?.entries).toEqual([{ id: 'aaaaaaaaaaa', title: 'One', duration: null }]);
  });

  it('types audio by extension', () => {
    expect(contentTypeFor('/c/a.m4a')).toBe('audio/mp4');
    expect(contentTypeFor('/c/a.webm')).toBe('audio/webm');
  });
});

describe('createYouTubeHelper with a stand-in yt-dlp', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dojo-yt-'));
  const cacheDir = join(dir, 'cache');
  const helper = createYouTubeHelper({ bin: fakeYtDlp(dir), cacheDir, fetch: offline });

  it('reports the version', async () => {
    expect(await helper.version()).toBe('2026.12.06');
  });

  it('lists a playlist and a video', async () => {
    expect(await helper.list('playlist', 'PLwarm')).toEqual({
      title: 'Warm-up',
      entries: [{ id: 'aaaaaaaaaaa', title: 'One', duration: 61 }],
    });
    expect((await helper.list('video', 'aaaaaaaaaaa')).entries).toHaveLength(1);
  });

  it('streams a playlist entry by entry and shares the listing with the next ask', async () => {
    const job = helper.listStream('PLstream');
    const seen: number[] = [];
    await new Promise<void>((done) => {
      const stop = job.watch(() => {
        seen.push(job.entries.length);
        if (job.done) {
          stop();
          done();
        }
      });
    });
    expect(job.title).toBe('Warm-up');
    expect(job.entries.map((e) => e.title)).toEqual(['One', 'Three']);
    // Lazy, or yt-dlp reads every page of the playlist before printing the first entry.
    expect(readFileSync(join(dir, 'args.log'), 'utf8')).toContain('--lazy-playlist');
    expect(seen[0]).toBe(1); // the first track was out before the rest
    expect(helper.listStream('PLstream')).toBe(job);
    expect(() => helper.listStream('bad id!')).toThrow(HelperError);
  });

  it('serves the streamed playlist as JSON lines, and a bad id as an HTTP error', async () => {
    const { createServer } = await import('node:http');
    const server = createServer((req, res) => void helper.handle(req, res));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as { port: number };
    const get = (path: string) => fetch(`http://127.0.0.1:${port}${path}`, { headers: { 'x-dojo-youtube': '1' } });
    try {
      const ok = await get('/list-stream?id=PLhttp');
      expect(ok.status).toBe(200);
      const lines = (await ok.text()).trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>);
      expect(lines[0]).toEqual({ title: 'Warm-up' });
      expect(lines.flatMap((l) => (l.entries as { title: string }[] | undefined) ?? []).map((e) => e.title)).toEqual(['One', 'Three']);
      expect(lines.at(-1)).toEqual({ done: true });
      expect((await get('/list-stream?id=bad%20id!')).status).toBe(400);
    } finally {
      server.close();
    }
  });

  it("opens a Mix on its seed video at once (oEmbed), then adds yt-dlp's tracks without repeating it", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ title: 'One', author_name: 'Kiko Brandt' })));
    const mixHelper = createYouTubeHelper({ bin: fakeYtDlp(dir), cacheDir, fetch });
    const job = mixHelper.listStream('RDaaaaaaaaaaa');
    const firsts: string[][] = [];
    await new Promise<void>((done) => {
      const stop = job.watch(() => {
        firsts.push(job.entries.map((e) => e.id));
        if (job.done) {
          stop();
          done();
        }
      });
    });
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain('oembed');
    expect(firsts[0]).toEqual(['aaaaaaaaaaa']); // the seed, before yt-dlp printed anything
    expect(job.title).toBe('Mix - One');
    expect(job.entries.map((e) => e.id)).toEqual(['aaaaaaaaaaa', 'ccccccccccc']);
    expect(job.entries[0]).toMatchObject({ title: 'One', channel: 'Kiko Brandt' });
  });

  it('lists a Mix from its watch page before yt-dlp has started, and is done then, without waiting for yt-dlp', async () => {
    const fetch = vi.fn(async (url: string | URL | Request) =>
      String(url).includes('oembed')
        ? new Response('Unauthorized', { status: 401 })
        : new Response(watchPageHtml(['aaaaaaaaaaa', 'bbbbbbbbbbb'])),
    );
    const mixHelper = createYouTubeHelper({ bin: fakeYtDlp(dir), cacheDir, fetch });
    const job = mixHelper.listStream('RDaaaaaaaaaaa');
    const firsts: string[][] = [];
    await new Promise<void>((done) => {
      const stop = job.watch(() => {
        firsts.push(job.entries.map((e) => e.id));
        if (job.done) {
          stop();
          done();
        }
      });
    });
    expect(String((fetch.mock.calls.find((c) => !String(c[0]).includes('oembed')) as unknown[])[0])).toBe(
      'https://www.youtube.com/watch?v=aaaaaaaaaaa&list=RDaaaaaaaaaaa',
    );
    expect(firsts[0]).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb']); // the page, before yt-dlp printed anything
    expect(job.title).toBe('Mix – One');
    expect(job.entries.map((e) => e.id)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb']);
    expect(job.error).toBeNull();
  });

  it('reads a playlist from its /playlist page, and knows when YouTube has more', () => {
    const page = playlistFromPage(playlistPageHtml(['aaaaaaaaaaa', 'bbbbbbbbbbb']));
    expect(page).toEqual({
      title: 'Jamaica Reggaeton',
      more: false,
      entries: [
        { id: 'aaaaaaaaaaa', title: 'Limb By Limb', duration: 235, channel: 'Cutty Ranks - Topic' },
        { id: 'bbbbbbbbbbb', title: 'Track 1', duration: 235, channel: 'Cutty Ranks - Topic' },
      ],
    });
    expect(playlistFromPage(playlistPageHtml(['aaaaaaaaaaa'], true))?.more).toBe(true);
    expect(playlistFromPage('<html>no data</html>')).toBeNull();
  });

  it('lists a playlist from its page and is done then, without waiting for yt-dlp', async () => {
    const fetch = vi.fn(async () => new Response(playlistPageHtml(['aaaaaaaaaaa', 'bbbbbbbbbbb'])));
    const pageHelper = createYouTubeHelper({ bin: fakeYtDlp(dir), cacheDir, fetch });
    const job = pageHelper.listStream('PLpagedonealready');
    await new Promise<void>((done) => {
      const stop = job.watch(() => {
        if (job.done) {
          stop();
          done();
        }
      });
    });
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toBe('https://www.youtube.com/playlist?list=PLpagedonealready');
    expect(job.title).toBe('Jamaica Reggaeton');
    expect(job.entries.map((e) => e.id)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb']);
  });

  it('lets yt-dlp bring the rest when the page says there is more, without repeats', async () => {
    const fetch = vi.fn(async () => new Response(playlistPageHtml(['aaaaaaaaaaa'], true)));
    const pageHelper = createYouTubeHelper({ bin: fakeYtDlp(dir), cacheDir, fetch });
    const job = pageHelper.listStream('PLpagehasmoreone');
    await new Promise<void>((done) => {
      const stop = job.watch(() => {
        if (job.done) {
          stop();
          done();
        }
      });
    });
    expect(job.entries.map((e) => e.id)).toEqual(['aaaaaaaaaaa', 'ccccccccccc']);
    expect(job.error).toBeNull();
  });

  it("asks YouTube's API for a Mix when the watch page comes without it, and logs why", async () => {
    const logs: string[] = [];
    const watchData = JSON.parse(/ytInitialData = (.*);<\/script>/.exec(watchPageHtml(['aaaaaaaaaaa', 'bbbbbbbbbbb']))![1]) as unknown;
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u.includes('oembed')) return new Response('Unauthorized', { status: 401 });
      if (u.includes('/youtubei/v1/next')) {
        expect(init?.method).toBe('POST');
        expect(JSON.parse(String(init?.body))).toMatchObject({ videoId: 'aaaaaaaaaaa', playlistId: 'RDaaaaaaaaaaa' });
        return Response.json(watchData);
      }
      return new Response('<html>consent</html>');
    });
    const apiHelper = createYouTubeHelper({ bin: fakeYtDlp(dir), cacheDir, fetch, log: (l) => logs.push(l) });
    const job = apiHelper.listStream('RDaaaaaaaaaaa');
    await new Promise<void>((done) => {
      const stop = job.watch(() => {
        if (job.done) {
          stop();
          done();
        }
      });
    });
    expect(job.entries.map((e) => e.id)).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb']);
    expect(logs.join('\n')).toContain('watch page missed (no ytInitialData)');
    expect(logs.join('\n')).toContain('watch page done');
  });

  it("reads a YouTube Mix from its seed video's page, capped at its first 25 tracks", async () => {
    await helper.list('playlist', 'RD14e_Z0v-n_8');
    const args = readFileSync(join(dir, 'args.log'), 'utf8').trim().split('\n').pop()!;
    expect(args).toContain('--playlist-end 25');
    expect(args).toContain('https://www.youtube.com/watch?v=14e_Z0v-n_8&list=RD14e_Z0v-n_8');
  });

  it('rejects bad ids before running anything', async () => {
    await expect(helper.list('video', '--exec=rm')).rejects.toMatchObject({ status: 400 });
    await expect(helper.audio('../../etc/pw')).rejects.toMatchObject({ status: 400 });
  });

  it("passes yt-dlp's error on", async () => {
    await expect(helper.list('video', 'xxxxxxxxxxx')).rejects.toMatchObject({ status: 502, message: 'Video unavailable' });
  });

  it('downloads once, shares a concurrent request, and serves the cache after', async () => {
    const [a, b] = await Promise.all([helper.audio('aaaaaaaaaaa'), helper.audio('aaaaaaaaaaa')]);
    expect(a).toBe(join(cacheDir, 'aaaaaaaaaaa.m4a'));
    expect(b).toBe(a);
    expect(await helper.audio('aaaaaaaaaaa')).toBe(a);
    expect(readdirSync(cacheDir)).toEqual(['aaaaaaaaaaa.m4a']);
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(join(dir, 'downloads.log'), 'utf8').trim().split('\n')).toHaveLength(1);
  });

  it("runs at most BACKGROUND_DOWNLOADS background downloads, and a deck's never waits behind them", async () => {
    const slowDir = mkdtempSync(join(tmpdir(), 'dojo-yt-slow-'));
    const bin = join(slowDir, 'yt-dlp');
    writeFileSync(
      bin,
      `#!/bin/sh
case " $* " in
  *--version*) echo 2026.12.06 ;;
  *)
    out=""; prev=""
    for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done
    id=$(basename "$out" | cut -c1-11)
    echo "start $id" >> "${slowDir}/runs.log"
    sleep 0.3
    echo "end $id" >> "${slowDir}/runs.log"
    printf 'm4adata' > "$(echo "$out" | sed 's/%(ext)s/m4a/')" ;;
esac
`,
    );
    chmodSync(bin, 0o755);
    const slow = createYouTubeHelper({ bin, cacheDir: join(slowDir, 'cache'), fetch: offline });
    const ids = ['bg000000001', 'bg000000002', 'bg000000003', 'bg000000004'];
    const background = ids.map((id) => slow.audio(id, { background: true }));
    await new Promise((r) => setTimeout(r, 50));
    const deck = slow.audio('deck0000001');
    const promoted = slow.audio('bg000000004'); // a deck asks for one still waiting
    await Promise.all([...background, deck, promoted]);
    const runs = readFileSync(join(slowDir, 'runs.log'), 'utf8').trim().split('\n');
    let now = 0;
    let most = 0;
    for (const r of runs) most = Math.max(most, (now += r.startsWith('start') ? 1 : -1));
    expect(most).toBe(BACKGROUND_DOWNLOADS + 2); // two background, plus the deck's and the one it asked for
    const started = runs.filter((r) => r.startsWith('start')).map((r) => r.slice(6));
    expect(started.indexOf('deck0000001')).toBeLessThan(started.indexOf('bg000000003'));
    expect(started.indexOf('bg000000004')).toBeLessThan(started.indexOf('bg000000003'));
  });

  it('says yt-dlp is missing', async () => {
    const missing = createYouTubeHelper({ bin: join(dir, 'nope'), cacheDir, fetch: offline });
    await expect(missing.version()).rejects.toMatchObject({ status: 503 });
  });

  it('finds yt-dlp once through a lookup, and tries a failed lookup again', async () => {
    const find = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(fakeYtDlp(dir));
    const lazy = createYouTubeHelper({ bin: find, cacheDir, fetch: offline });
    await expect(lazy.version()).rejects.toMatchObject({ status: 503, message: expect.stringContaining('offline') });
    expect(await lazy.version()).toBe('2026.12.06');
    expect(await lazy.version()).toBe('2026.12.06');
    expect(find).toHaveBeenCalledTimes(2);
  });
});

/** A stand-in yt-dlp that fails every download with YouTube's bot check, and logs its arguments. */
function botCheckedYtDlp(dir: string): string {
  const bin = join(dir, 'yt-dlp-bot');
  writeFileSync(
    bin,
    `#!/bin/sh
echo "$*" >> "${dir}/bot-args.log"
echo "ERROR: [youtube] ccccccccccc: Sign in to confirm you\u2019re not a bot. This helps protect our community." >&2
exit 1
`,
  );
  chmodSync(bin, 0o755);
  return bin;
}

describe("YouTube's bot check", () => {
  it('is recognised with a curly or straight apostrophe', () => {
    expect(isBotCheck("ERROR: Sign in to confirm you're not a bot.")).toBe(true);
    expect(isBotCheck('ERROR: Sign in to confirm you\u2019re not a bot.')).toBe(true);
    expect(isBotCheck('ERROR: Video unavailable')).toBe(false);
  });

  it('says to use browser cookies, then pauses downloads instead of asking YouTube again', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dojo-yt-bot-'));
    let t = 1000;
    const helper = createYouTubeHelper({ bin: botCheckedYtDlp(dir), cacheDir: join(dir, 'cache'), now: () => t, fetch: offline });
    await expect(helper.audio('ccccccccccc')).rejects.toMatchObject({
      status: 429,
      message: expect.stringContaining('DOJO_YOUTUBE_COOKIES=chrome'),
    });
    await expect(helper.audio('ddddddddddd')).rejects.toMatchObject({ status: 429 });
    expect(readFileSync(join(dir, 'bot-args.log'), 'utf8').trim().split('\n')).toHaveLength(1);
    t += BOT_CHECK_PAUSE_MS;
    await expect(helper.audio('ddddddddddd')).rejects.toMatchObject({ status: 429 });
    expect(readFileSync(join(dir, 'bot-args.log'), 'utf8').trim().split('\n')).toHaveLength(2);
  });

  it("passes the chosen browser's cookies to every yt-dlp run", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dojo-yt-bot-'));
    const helper = createYouTubeHelper({ bin: botCheckedYtDlp(dir), cacheDir: join(dir, 'cache'), cookiesFrom: 'firefox', fetch: offline });
    await expect(helper.list('playlist', 'PLwarm')).rejects.toMatchObject({
      status: 429,
      message: expect.stringContaining('cookies from firefox'),
    });
    expect(readFileSync(join(dir, 'bot-args.log'), 'utf8')).toMatch(/^--cookies-from-browser firefox /);
  });
});
