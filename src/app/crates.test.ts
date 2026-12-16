import { describe, expect, it, vi } from 'vitest';
import { createMemoryCache } from '../library/track-cache';
import type { PickedFile } from '../library/providers';
import { createFakeSource } from '../ui/source/fake-source';
import { REMEMBERED_KEY, createCrateRegistry, loadRemembered } from './crates';

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), map };
}

const deps = { cache: createMemoryCache(), decode: vi.fn(async () => ({ duration: 1 }) as AudioBuffer), analyse: vi.fn(async () => 120), notifyDelay: 0 };
const file = (path: string): PickedFile =>
  Object.assign(new Blob(['x']), { name: path.split('/').pop()!, lastModified: 1, webkitRelativePath: path });

function setup(storage = memoryStorage(), connected = true) {
  const connect = vi.fn((id: string) => (connected && id === 'koofr' ? createFakeSource({ email: 'a', password: 'right' }) : null));
  return { registry: createCrateRegistry({ deps, connect, storage }), storage, connect };
}

describe('createCrateRegistry', () => {
  it('adds local folders, replacing one of the same name, and skips folders without audio', () => {
    const { registry } = setup();
    const listener = vi.fn();
    registry.subscribe(listener);
    expect(registry.addLocal([file('Notes/a.txt')])).toBeNull();
    const first = registry.addLocal([file('Crate/a.mp3')])!;
    expect(first).toMatchObject({ kind: 'local', sourceName: 'Local files' });
    const dispose = vi.spyOn(first.crate, 'dispose');
    registry.addLocal([file('Crate/b.mp3')]);
    expect(dispose).toHaveBeenCalled();
    expect(registry.list()).toHaveLength(1);
    expect(registry.get(first.crate.id)).toBeDefined();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('adds and remembers a cloud folder', () => {
    const { registry, storage } = setup();
    const entry = registry.addCloud({ sourceId: 'koofr', path: '/Music', name: 'Music' })!;
    expect(entry).toMatchObject({ kind: 'cloud', sourceName: 'Koofr' });
    expect(loadRemembered(storage)).toEqual([{ sourceId: 'koofr', path: '/Music', name: 'Music' }]);
    registry.addCloud({ sourceId: 'koofr', path: '/Music', name: 'Music' });
    expect(loadRemembered(storage)).toHaveLength(1);
    expect(registry.list()).toHaveLength(1);
  });

  it('restores remembered cloud crates once, on start, when signed in', () => {
    const storage = memoryStorage({ [REMEMBERED_KEY]: JSON.stringify([{ sourceId: 'koofr', path: '/Music', name: 'Music' }]) });
    const { registry, connect } = setup(storage);
    expect(registry.list()).toHaveLength(0);
    registry.start();
    registry.start();
    expect(connect).toHaveBeenCalledTimes(1);
    expect(registry.list().map((e) => e.crate.name)).toEqual(['Samples', 'Music']);
  });

  it('skips remembered crates without credentials, and ignores junk storage', () => {
    const { registry } = setup(memoryStorage({ [REMEMBERED_KEY]: JSON.stringify([{ sourceId: 'koofr', path: '/x', name: 'x' }]) }), false);
    registry.start();
    expect(registry.list().map((e) => e.kind)).toEqual(['samples']);
    expect(registry.addCloud({ sourceId: 'koofr', path: '/x', name: 'x' })).toBeNull();
    expect(loadRemembered(memoryStorage({ [REMEMBERED_KEY]: '{bad' }))).toEqual([]);
    expect(loadRemembered(memoryStorage({ [REMEMBERED_KEY]: '[1, {"sourceId": 2}]' }))).toEqual([]);
  });

  it('adds the Samples crate on start, filled at once without downloading a track', async () => {
    const decode = vi.fn(async () => ({ duration: 1 }) as AudioBuffer);
    const registry = createCrateRegistry({ deps: { ...deps, cache: createMemoryCache(), decode }, connect: () => null, storage: memoryStorage() });
    registry.start();
    const samples = registry.list()[0];
    expect(samples).toMatchObject({ kind: 'samples', sourceName: 'Samples' });
    await samples.crate.idle();
    const tracks = samples.crate.state().albums.flatMap((a) => a.tracks);
    expect(tracks.length).toBeGreaterThanOrEqual(4);
    expect(tracks.every((t) => typeof t.bpm === 'number' && t.musicKey !== undefined)).toBe(true);
    expect(decode).not.toHaveBeenCalled();
  });

  describe('remove', () => {
    const music = { sourceId: 'koofr', path: '/Music', name: 'Music' };
    const album = { sourceId: 'koofr', path: '/Some Album', name: 'Some Album' };

    it('disposes a cloud crate, drops it, emits and forgets only that folder', () => {
      const { registry, storage } = setup();
      registry.addCloud(music);
      const entry = registry.addCloud(album)!;
      const dispose = vi.spyOn(entry.crate, 'dispose');
      const listener = vi.fn();
      registry.subscribe(listener);
      expect(registry.remove(entry.crate.id)).toBe(true);
      expect(dispose).toHaveBeenCalled();
      expect(listener).toHaveBeenCalledTimes(1);
      expect(registry.list().map((e) => e.crate.name)).toEqual(['Music']);
      expect(loadRemembered(storage)).toEqual([music]);
    });

    it('does not bring a removed crate back on start', () => {
      const { registry, storage } = setup();
      registry.addCloud(album);
      registry.remove(registry.list()[0].crate.id);
      const again = setup(storage).registry;
      again.start();
      expect(again.list().map((e) => e.kind)).toEqual(['samples']);
    });

    it('drops a local crate without touching storage', () => {
      const { registry, storage } = setup();
      registry.addCloud(music);
      const local = registry.addLocal([file('Crate/a.mp3')])!;
      const before = storage.map.get(REMEMBERED_KEY);
      expect(registry.remove(local.crate.id)).toBe(true);
      expect(registry.list()).toHaveLength(1);
      expect(storage.map.get(REMEMBERED_KEY)).toBe(before);
    });

    it('is a no-op for an unknown id', () => {
      const { registry } = setup();
      registry.addCloud(music);
      const listener = vi.fn();
      registry.subscribe(listener);
      expect(registry.remove('nope')).toBe(false);
      expect(listener).not.toHaveBeenCalled();
      expect(registry.list()).toHaveLength(1);
    });
  });
});
