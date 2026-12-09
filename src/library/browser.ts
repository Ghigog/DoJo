import { analyseBpm } from '../audio/beat/beat';
import { analyseKey } from '../audio/key/key';
import type { LibraryDeps } from './library';
import { createIdbCache } from './track-cache';

/** Decodes a whole file off the playback graph, so background analysis never touches the decks. */
export async function decodeBlob(blob: Blob): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, 1, 44100);
  return ctx.decodeAudioData(await blob.arrayBuffer());
}

/** The real dependencies: IndexedDB cache, offline decoding and the decks' own BPM detector. */
export function browserLibraryDeps(): LibraryDeps {
  return { cache: createIdbCache(), decode: decodeBlob, analyse: analyseBpm, analyseKey };
}
