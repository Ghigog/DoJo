import { buildListing } from '../../cloud/listing';
import {
  AUTH_ERROR_MESSAGE,
  SourceError,
  unreachableMessage,
  type Credentials,
  type MusicSource,
  type SourceDescriptor,
} from '../../cloud/source';

export const FAKE_DESCRIPTOR: SourceDescriptor = {
  id: 'koofr',
  displayName: 'Koofr',
  icon: 'koofr',
  auth: 'app-password',
};

type Node = { folders: string[]; files: [string, number][] };

/** Port paths like Koofr's: `/<mount>/<path>`; `/` lists the mounts. */
export const FAKE_TREE: Record<string, Node> = {
  '/': { folders: ['Music', 'Shared'], files: [] },
  '/music': { folders: ['House', 'Breaks'], files: [['intro.mp3', 3_400_000], ['notes.txt', 900], ['cover.jpg', 120_000]] },
  '/music/house': { folders: [], files: [['Night Drive.wav', 41_000_000], ['Loop 124.flac', 18_500_000], ['readme.md', 300]] },
  '/music/breaks': { folders: [], files: [] },
  '/shared': { folders: [], files: [['Warmup.m4a', 7_200_000]] },
};

export interface FakeOptions {
  /** The only password that works. */
  password?: string;
  /** Make every request fail as unreachable. */
  failing?: boolean;
}

export function createFakeSource(credentials: Credentials, options: FakeOptions = {}): MusicSource {
  const { password = 'right', failing = false } = options;
  const name = FAKE_DESCRIPTOR.displayName;
  const check = () => {
    if (failing) throw new SourceError('unreachable', unreachableMessage(name));
    if (credentials.password !== password) throw new SourceError('auth', AUTH_ERROR_MESSAGE);
  };
  return {
    descriptor: FAKE_DESCRIPTOR,
    async connect() {
      check();
    },
    async list(path) {
      check();
      const key = path.toLowerCase().replace(/\/+$/, '') || '/';
      const node = FAKE_TREE[key];
      if (!node) throw new SourceError('unreachable', unreachableMessage(name));
      const base = key === '/' ? '' : path.replace(/\/+$/, '');
      return buildListing(
        node.folders.map((n) => ({ name: n, path: `${base}/${n}` })),
        node.files.map(([n, size]) => ({ name: n, path: `${base}/${n}`, size })),
      );
    },
    async download() {
      check();
      return new Blob([]);
    },
  };
}
