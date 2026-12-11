import { isAudioFile } from '../cloud/listing';
import type { Listing, MusicSource, SourceFile } from '../cloud/source';
import type { CrateFile, CrateProvider } from './library';
import { blobReader, type RangeReader } from './tags/tags';
import { trackIdentity } from './track-cache';

/** A File from a folder picker; `webkitRelativePath` is "<picked folder>/<sub>/<name>". */
export type PickedFile = Pick<File, 'name' | 'size' | 'lastModified' | 'webkitRelativePath'> & Blob;

/** Folder of `relativePath` inside the picked folder: "Crate/A/B/x.mp3" → "A/B". */
export function relativeFolder(relativePath: string): string {
  const parts = relativePath.split('/').filter(Boolean);
  return parts.slice(1, -1).join('/');
}

/** The picked folder's own name from the files' relative paths. */
export function pickedFolderName(files: ArrayLike<PickedFile>, fallback = 'Local files'): string {
  const first = files[0]?.webkitRelativePath ?? '';
  return first.includes('/') ? first.split('/')[0] : fallback;
}

/** A crate over files from a local folder picker. Nothing leaves the browser. */
export function createLocalProvider(files: ArrayLike<PickedFile>, name = pickedFolderName(files)): CrateProvider {
  const audio = Array.from(files).filter((f) => isAudioFile(f.name));
  return {
    id: `local:${name}`,
    name,
    async scan() {
      return audio.map(
        (f): CrateFile => ({
          key: f.webkitRelativePath || f.name,
          name: f.name,
          folder: relativeFolder(f.webkitRelativePath || f.name),
          size: f.size,
          // Name, size and date, so the same file in a moved or re-picked folder still hits the cache.
          identity: trackIdentity('local', f.name, f.size, f.lastModified),
          reader: blobReader(f),
          open: async () => f,
        }),
      );
    },
  };
}

/** Partial reads over a source's Range requests, clamped to the file so the server never sees a bad range. */
function rangeReader(source: MusicSource, path: string, size: number, signal: AbortSignal): RangeReader {
  return async (offset, length) => {
    const start = Math.max(0, offset);
    const n = Math.min(length, size - start);
    if (n <= 0) return new Uint8Array(0);
    return source.readRange!(path, start, n, signal);
  };
}

/** Folders deeper than this are not walked (guards against loops and huge trees). */
export const MAX_DEPTH = 6;

/** A crate over a folder of a cloud MusicSource, walked recursively. */
export function createSourceProvider(source: MusicSource, rootPath: string, name: string): CrateProvider {
  const root = rootPath.replace(/\/+$/, '');
  const sourceId = source.descriptor.id;
  return {
    id: `${sourceId}:${root || '/'}`,
    name,
    async scan(signal, onFound) {
      const out: CrateFile[] = [];
      const walk = async (path: string, depth: number): Promise<void> => {
        if (signal.aborted) throw signal.reason;
        const toCrateFile = (f: SourceFile): CrateFile => {
          const rel = f.path.slice(root.length).replace(/^\/+/, '');
          return {
            key: f.path,
            name: f.name,
            folder: relativeFolder(`x/${rel}`),
            size: f.size,
            identity: trackIdentity(sourceId, f.path, f.size),
            open: (options) => source.download(f.path, options),
            ...(f.tags ? { hint: f.tags } : {}),
            ...(source.readRange ? { reader: rangeReader(source, f.path, f.size, signal) } : {}),
          };
        };
        // Files go to the crate as soon as they are listed: a folder at a time, or a few
        // tracks at a time where the source hands them over as they come (a YouTube playlist).
        const take = (files: SourceFile[]) => {
          const here = files.map(toCrateFile);
          out.push(...here);
          if (here.length) onFound?.(here);
        };
        let listing: Listing;
        if (source.listEach) {
          listing = await source.listEach(path || '/', (files) => take(files), signal);
        } else {
          listing = await source.list(path || '/');
          take(listing.files);
        }
        if (depth >= MAX_DEPTH) return;
        for (const folder of listing.folders) await walk(folder.path, depth + 1);
      };
      await walk(root, 0);
      return out;
    },
  };
}
