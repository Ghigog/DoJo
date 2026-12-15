/** The music-source port. Deck, picker and browse code depend only on this file. */

export interface SourceDescriptor {
  id: string;
  displayName: string;
  icon: string;
  /** 'none': no sign-in, the sheet asks for a link instead (YouTube). */
  auth: 'app-password' | 'none';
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
  /** Shown instead of the size when set (a video's length). */
  detail?: string;
  /** What the source already knows about the track (a video's artist and title); file tags win over it. */
  tags?: { title?: string; artist?: string; genre?: string };
}

export interface Listing {
  /** The folder's own title when its path doesn't say it (a playlist's name). */
  title?: string;
  folders: SourceFolder[];
  files: SourceFile[];
}

export interface DownloadOptions {
  onProgress?: (loaded: number, total: number | null) => void;
  signal?: AbortSignal;
  /** A background read (the crate's BPM), not a deck's load: a slow source lets it wait its turn. */
  background?: boolean;
}

export interface MusicSource {
  descriptor: SourceDescriptor;
  /** Verifies the credentials; rejects with a SourceError. */
  connect(): Promise<void>;
  /** Lists one folder; `files` are audio only. */
  list(path: string): Promise<Listing>;
  /**
   * Lists one folder like `list`, handing over its files as they come in (a long
   * playlist is listed a page at a time), when the source can. `title` is the
   * folder's own title once known.
   */
  listEach?(path: string, onFiles: (files: SourceFile[], title?: string) => void, signal?: AbortSignal): Promise<Listing>;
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
