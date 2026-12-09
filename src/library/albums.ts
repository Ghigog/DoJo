import { generatedCover, type GeneratedCover } from './cover';
import type { KnownBpm } from './bpm-chip';
import type { CoverImage, TrackTags } from './tags/tags';

/** One audio file found in a crate, with its tags once read (null: none, undefined: not read yet). */
export interface ScannedTrack {
  /** Stable identity inside the crate (a path). */
  key: string;
  /** File name. */
  name: string;
  /** Folder path relative to the crate root, '' for the root itself. */
  folder: string;
  tags?: TrackTags | null;
  /** Analysed BPM: a number, null (none found) or undefined (still reading). */
  bpm?: KnownBpm;
  /** Length in seconds, once the file has been decoded. */
  duration?: number;
  /** Camelot key ("8A"): a code, null (none found) or undefined (not analysed yet). */
  musicKey?: string | null;
  /** The DJ's own genre, which wins over the tags'. */
  genre?: string;
  /** What the source knew before the file was read (a video's artist and title); the file's tags win. */
  hint?: TrackTags;
}

/** The tags to show: the source's hint, overlaid by the file's own tags. */
export function shownTags(t: ScannedTrack): TrackTags | null | undefined {
  if (!t.hint) return t.tags;
  return { ...t.hint, ...(t.tags ?? {}) };
}

export interface AlbumTrack {
  key: string;
  title: string;
  artist: string;
  track?: number;
  disc?: number;
  bpm: KnownBpm;
  duration?: number;
  /** Camelot key, see ScannedTrack.musicKey. */
  musicKey?: string | null;
  source: ScannedTrack;
}

export interface Album {
  /** Stable across rescans; also the seed for the generated cover. */
  id: string;
  /** 'album' from tags, 'folder' when grouped by sub-folder. */
  kind: 'album' | 'folder';
  artist: string;
  title: string;
  tracks: AlbumTrack[];
  /** Real art from the first track that has some. */
  cover?: CoverImage;
  /** Always present: used when there is no art, and for the card's edge colour. */
  generated: GeneratedCover;
}

export const FOLDER_ARTIST = 'Folder';
export const VARIOUS_ARTISTS = 'Various artists';
export const UNKNOWN_ARTIST = 'Unknown artist';

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** File name without its extension. */
export function baseTitle(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/**
 * Splits a leading track number off an untagged file title ("01 Night Bus",
 * "1. Night Bus", "01 - Night Bus", "01_Night Bus"). Names that are only a
 * number, or that start with a year-like number, are left alone.
 */
export function splitTrackNumber(title: string): { track?: number; title: string } {
  const m = /^\s*(\d{1,3})(?:\s*[-._)]\s*|\s+)(?=\S)/.exec(title);
  if (!m) return { title };
  return { track: Number(m[1]), title: title.slice(m[0].length) };
}

/** The folder above an album folder, read as its artist ("Artist/Album"); undefined at the top level. */
export function folderArtist(folder: string): string | undefined {
  const parts = folder.split('/').filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2] : undefined;
}

/** Last segment of a folder path; the crate's own name for the root. */
export function folderTitle(folder: string, crateName: string): string {
  const parts = folder.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? crateName;
}

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Groups a crate's tracks into albums: by album tag (and album artist, or the
 * folder for compilations without one), or by sub-folder when a track has no
 * album tag. Albums sort by artist then title; tracks by disc, number, title.
 */
export function groupAlbums(scanned: ScannedTrack[], crateName: string): Album[] {
  // Hints count as tags here; `source` keeps the track as scanned.
  const tracks = scanned.map((s) => (s.hint ? { ...s, tags: shownTags(s), scanned: s } : { ...s, scanned: s }));
  const groups = new Map<string, { kind: Album['kind']; title: string; folder: string; items: typeof tracks }>();
  for (const t of tracks) {
    const album = t.tags?.album;
    const key = album
      ? `album\u0000${norm(t.tags?.albumArtist ?? '')}\u0000${t.tags?.albumArtist ? '' : t.folder}\u0000${norm(album)}`
      : `folder\u0000${t.folder}`;
    let g = groups.get(key);
    if (!g) {
      g = album
        ? { kind: 'album', title: album, folder: t.folder, items: [] }
        : { kind: 'folder', title: folderTitle(t.folder, crateName), folder: t.folder, items: [] };
      groups.set(key, g);
    }
    g.items.push(t);
  }

  const albums: Album[] = [];
  for (const [id, g] of groups) {
    const albumTracks: AlbumTrack[] = g.items.map((t) => {
      const fromName = t.tags?.title ? undefined : splitTrackNumber(baseTitle(t.name));
      return {
        key: t.key,
        title: t.tags?.title ?? fromName!.title,
        artist: t.tags?.artist ?? t.tags?.albumArtist ?? '',
        track: t.tags?.track ?? fromName?.track,
        disc: t.tags?.disc,
        bpm: t.bpm,
        duration: t.duration,
        ...(t.musicKey !== undefined ? { musicKey: t.musicKey } : {}),
        source: t.scanned,
      };
    });
    albumTracks.sort(
      (a, b) =>
        (a.disc ?? 1) - (b.disc ?? 1) ||
        (a.track ?? Infinity) - (b.track ?? Infinity) ||
        collator.compare(a.title, b.title),
    );
    let artist = folderArtist(g.folder) ?? FOLDER_ARTIST;
    if (g.kind === 'album') {
      const tagged = g.items.find((t) => t.tags?.albumArtist)?.tags?.albumArtist;
      const artists = new Set(albumTracks.map((t) => t.artist).filter(Boolean).map(norm));
      artist =
        tagged ??
        (artists.size === 1 ? albumTracks.find((t) => t.artist)!.artist : artists.size > 1 ? VARIOUS_ARTISTS : UNKNOWN_ARTIST);
    }
    const cover = g.items.find((t) => t.tags?.cover)?.tags?.cover;
    albums.push({
      id,
      kind: g.kind,
      artist,
      title: g.title,
      tracks: albumTracks,
      ...(cover ? { cover } : {}),
      generated: generatedCover(id, g.kind === 'folder'),
    });
  }
  return albums.sort((a, b) => collator.compare(a.artist, b.artist) || collator.compare(a.title, b.title));
}
