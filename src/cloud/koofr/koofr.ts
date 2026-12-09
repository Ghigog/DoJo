import { buildListing } from '../listing';
import {
  AUTH_ERROR_MESSAGE,
  SourceError,
  unreachableMessage,
  type Credentials,
  type DownloadOptions,
  type Listing,
  type MusicSource,
  type SourceDescriptor,
} from '../source';

export const KOOFR_DESCRIPTOR: SourceDescriptor = {
  id: 'koofr',
  displayName: 'Koofr',
  icon: 'koofr',
  auth: 'app-password',
};

export interface KoofrMount {
  id: string;
  name: string;
}

export interface KoofrClientOptions {
  fetch: typeof fetch;
  baseUrl?: string;
  credentials: Credentials;
}

export interface KoofrClient {
  listMounts(): Promise<KoofrMount[]>;
  list(mountId: string, path: string): Promise<Listing>;
  download(mountId: string, path: string, options?: DownloadOptions): Promise<Blob>;
  readRange(mountId: string, path: string, offset: number, length: number, signal?: AbortSignal): Promise<Uint8Array>;
}

function basicAuth({ email, password }: Credentials): string {
  const bytes = new TextEncoder().encode(`${email}:${password}`);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return `Basic ${btoa(binary)}`;
}

const unreachable = () => new SourceError('unreachable', unreachableMessage(KOOFR_DESCRIPTOR.displayName));

function joinPath(parent: string, name: string): string {
  return `${parent.replace(/\/+$/, '')}/${name}`;
}

export function createKoofrClient({ fetch: doFetch, baseUrl = '/koofr', credentials }: KoofrClientOptions): KoofrClient {
  const authorization = basicAuth(credentials);

  async function request(url: string, signal?: AbortSignal, extra: Record<string, string> = {}): Promise<Response> {
    let res: Response;
    try {
      res = await doFetch(url, { headers: { Authorization: authorization, ...extra }, signal });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw unreachable();
    }
    if (res.status === 401 || res.status === 403) throw new SourceError('auth', AUTH_ERROR_MESSAGE);
    if (res.status === 404 || res.status >= 500) throw unreachable();
    if (!res.ok) throw unreachable();
    return res;
  }

  async function json<T>(url: string): Promise<T> {
    const res = await request(url);
    try {
      return (await res.json()) as T;
    } catch {
      throw unreachable();
    }
  }

  const q = encodeURIComponent;

  return {
    async listMounts() {
      const data = await json<{ mounts?: KoofrMount[] }>(`${baseUrl}/api/v2/mounts`);
      return (data.mounts ?? []).map((m) => ({ id: m.id, name: m.name }));
    },

    async list(mountId, path) {
      const data = await json<{ files?: { name: string; type: string; size?: number }[] }>(
        `${baseUrl}/api/v2/mounts/${q(mountId)}/files/list?path=${q(path)}`,
      );
      const entries = data.files ?? [];
      return buildListing(
        entries.filter((e) => e.type === 'dir').map((e) => ({ name: e.name, path: joinPath(path, e.name) })),
        entries
          .filter((e) => e.type !== 'dir')
          .map((e) => ({ name: e.name, path: joinPath(path, e.name), size: e.size ?? 0 })),
      );
    },

    async readRange(mountId, path, offset, length, signal) {
      if (length <= 0) return new Uint8Array(0);
      // Our own controller, so a server that ignores Range doesn't stream the whole file.
      const controller = new AbortController();
      const stop = () => controller.abort(signal?.reason);
      signal?.addEventListener('abort', stop, { once: true });
      try {
        const res = await request(
          `${baseUrl}/content/api/v2/mounts/${q(mountId)}/files/get?path=${q(path)}`,
          controller.signal,
          { Range: `bytes=${offset}-${offset + length - 1}` },
        );
        if (res.status !== 206) {
          controller.abort();
          throw unreachable();
        }
        return new Uint8Array(await res.arrayBuffer());
      } finally {
        signal?.removeEventListener('abort', stop);
      }
    },

    async download(mountId, path, { onProgress, signal } = {}) {
      const res = await request(
        `${baseUrl}/content/api/v2/mounts/${q(mountId)}/files/get?path=${q(path)}`,
        signal,
      );
      const header = res.headers.get('Content-Length');
      const parsed = header === null ? NaN : Number(header);
      const total = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
      const type = res.headers.get('Content-Type') ?? '';
      if (!res.body) {
        const blob = await res.blob();
        onProgress?.(blob.size, total ?? blob.size);
        return blob;
      }
      const reader = res.body.getReader();
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let loaded = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value as Uint8Array<ArrayBuffer>);
          loaded += value.byteLength;
          onProgress?.(loaded, total);
        }
      } catch (err) {
        if (signal?.aborted) throw err;
        throw unreachable();
      }
      return new Blob(chunks, { type });
    },
  };
}

/**
 * Koofr as a MusicSource. Port paths are `/<mountId>/<path in mount>`;
 * the root `/` lists the mounts as folders.
 */
export function createKoofrSource(options: KoofrClientOptions): MusicSource {
  const client = createKoofrClient(options);
  const split = (path: string): { mountId: string; rest: string } => {
    const [, mountId = '', ...parts] = path.split('/');
    return { mountId, rest: `/${parts.join('/')}` };
  };
  return {
    descriptor: KOOFR_DESCRIPTOR,
    async connect() {
      await client.listMounts();
    },
    async list(path) {
      const { mountId, rest } = split(path);
      if (!mountId) {
        const mounts = await client.listMounts();
        return buildListing(mounts.map((m) => ({ name: m.name, path: `/${m.id}` })), []);
      }
      const listing = await client.list(mountId, rest);
      const prefix = `/${mountId}`;
      return {
        folders: listing.folders.map((f) => ({ ...f, path: prefix + f.path })),
        files: listing.files.map((f) => ({ ...f, path: prefix + f.path })),
      };
    },
    download(path, opts) {
      const { mountId, rest } = split(path);
      return client.download(mountId, rest, opts);
    },
    readRange(path, offset, length, signal) {
      const { mountId, rest } = split(path);
      return client.readRange(mountId, rest, offset, length, signal);
    },
  };
}
