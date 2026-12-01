import type { Listing, SourceFile, SourceFolder } from './source';

const AUDIO_EXTENSIONS = ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac'];

export function isAudioFile(name: string): boolean {
  const dot = name.lastIndexOf('.');
  return dot >= 0 && AUDIO_EXTENSIONS.includes(name.slice(dot + 1).toLowerCase());
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });

/** Folders first, then audio files only; each group sorted by name. */
export function buildListing(folders: SourceFolder[], files: SourceFile[]): Listing {
  return {
    folders: [...folders].sort(byName),
    files: files.filter((f) => isAudioFile(f.name)).sort(byName),
  };
}

/** Compact size for the mono size column, e.g. "8.4 MB". */
export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}
