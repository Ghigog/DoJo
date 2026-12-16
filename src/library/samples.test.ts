import { describe, expect, it, vi } from 'vitest';
import { createSamplesProvider, SAMPLES_ID } from './samples';
import { SAMPLE_TRACKS } from './samples-list';

describe('samples', () => {
  it('lists every sample with its tags, BPM and key known up front', async () => {
    const files = await createSamplesProvider().scan(new AbortController().signal);
    expect(files.map((f) => f.key)).toEqual(SAMPLE_TRACKS.map((t) => t.file));
    expect(files[0].hint).toMatchObject({ title: SAMPLE_TRACKS[0].title, artist: SAMPLE_TRACKS[0].artist, album: SAMPLE_TRACKS[0].album });
    expect(files[0].known).toMatchObject({ bpm: SAMPLE_TRACKS[0].bpm, musicKey: SAMPLE_TRACKS[0].musicKey });
    expect(files[0].identity).toContain(SAMPLES_ID);
  });

  it('keeps the bundle small: under 3.5 MB a track, all of them under 25 MB', () => {
    for (const t of SAMPLE_TRACKS) expect(t.size).toBeLessThan(3.5e6);
    expect(SAMPLE_TRACKS.reduce((n, t) => n + t.size, 0)).toBeLessThan(25e6);
  });

  it('downloads a sample from the base path, with progress', async () => {
    const body = new Uint8Array([1, 2, 3, 4]);
    const fetchFn = vi.fn(async () => new Response(body, { headers: { 'content-length': '4', 'content-type': 'audio/mpeg' } }));
    const [file] = await createSamplesProvider([SAMPLE_TRACKS[0]], '/x/samples/', fetchFn).scan(new AbortController().signal);
    const onProgress = vi.fn();
    const blob = await file.open({ onProgress });
    expect(fetchFn).toHaveBeenCalledWith(`/x/samples/${SAMPLE_TRACKS[0].file}`, { signal: undefined });
    expect(blob.size).toBe(4);
    expect(onProgress).toHaveBeenLastCalledWith(4, 4);
  });

  it('fails a missing sample', async () => {
    const fetchFn = vi.fn(async () => new Response('', { status: 404 }));
    const [file] = await createSamplesProvider([SAMPLE_TRACKS[0]], '/', fetchFn).scan(new AbortController().signal);
    await expect(file.open()).rejects.toThrow('404');
  });
});
