export interface CoverImage {
  mime: string;
  data: Uint8Array;
}

/** What the crate needs from a file's tags. Every field is optional. */
export interface TrackTags {
  title?: string;
  artist?: string;
  albumArtist?: string;
  album?: string;
  track?: number;
  disc?: number;
  /** Genre as tagged; several values are joined with '; ' (see `splitGenres`). */
  genre?: string;
  cover?: CoverImage;
}

/** Drops empty fields; null when nothing useful is left. */
export function compactTags(tags: TrackTags): TrackTags | null {
  const out: TrackTags = {};
  if (tags.title) out.title = tags.title;
  if (tags.artist) out.artist = tags.artist;
  if (tags.albumArtist) out.albumArtist = tags.albumArtist;
  if (tags.album) out.album = tags.album;
  if (tags.track !== undefined && Number.isFinite(tags.track) && tags.track > 0) out.track = tags.track;
  if (tags.disc !== undefined && Number.isFinite(tags.disc) && tags.disc > 0) out.disc = tags.disc;
  if (tags.genre) out.genre = tags.genre;
  if (tags.cover && tags.cover.data.length > 0) out.cover = tags.cover;
  return Object.keys(out).length ? out : null;
}
