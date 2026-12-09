/** The music-source port. Deck, picker and browse code depend only on this file. */

export interface SourceDescriptor {
  id: string;
  displayName: string;
  icon: string;
  auth: 'app-password';
}

export interface Credentials {
  email: string;
  password: string;
}

export interface SourceFolder {
  name: string;
  path: string;
}

export interface SourceFile {
  name: string;
  path: string;
  size: number;
}

export interface Listing {
  folders: SourceFolder[];
  files: SourceFile[];
}

export interface DownloadOptions {
  onProgress?: (loaded: number, total: number | null) => void;
  signal?: AbortSignal;
}

export interface MusicSource {
  descriptor: SourceDescriptor;
  /** Verifies the credentials; rejects with a SourceError. */
  connect(): Promise<void>;
  /** Lists one folder; `files` are audio only. */
  list(path: string): Promise<Listing>;
  download(path: string, options?: DownloadOptions): Promise<Blob>;
  /**
   * Reads `length` bytes at `offset` (an HTTP Range request), when the source can.
   * Lets the library read tags without downloading whole files. Rejects when the
   * server ignores the range, rather than downloading everything.
   */
  readRange?(path: string, offset: number, length: number, signal?: AbortSignal): Promise<Uint8Array>;
}

export type SourceErrorKind = 'auth' | 'unreachable';

export const AUTH_ERROR_MESSAGE = 'Wrong email or app password';

export function unreachableMessage(sourceName: string): string {
  return `Can't reach ${sourceName}. Your local files still work.`;
}

export class SourceError extends Error {
  readonly kind: SourceErrorKind;
  constructor(kind: SourceErrorKind, message: string) {
    super(message);
    this.name = 'SourceError';
    this.kind = kind;
  }
}
