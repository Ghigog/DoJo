/**
 * Artist and title from a YouTube video's title and channel, pure. Music videos are
 * usually titled "Artist - Title (Official Video)"; auto-generated channels are
 * "Artist - Topic". Lets YouTube tracks sit by artist in the library like tagged files.
 */

/** Bracketed noise that isn't part of the song's name. Mixes and remixes are kept. */
const NOISE =
  /\s*[([](?:official\s*)?(?:music\s*)?(?:hd|hq|4k|video|audio|visuali[sz]er|lyrics?(?:\s*video)?|lyric\s*video|official|clip\s*officiel|explicit|free\s*download|out\s*now)(?:\s*video)?[)\]]\s*/gi;

/** Separators between artist and title: " - ", " – ", " — ", " | ". */
const SEPARATOR = /\s+[-–—|]\s+/;

/** "Artist - Topic", "ArtistVEVO", "Artist Official" → "Artist". */
export function channelArtist(channel: string | undefined): string | undefined {
  if (!channel) return undefined;
  const name = channel
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s+official$/i, '')
    .trim();
  return name || undefined;
}

export function cleanVideoTitle(title: string): string {
  return title.replace(NOISE, ' ').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Splits "Artist - Title" when the title has one separator; otherwise the title
 * stays whole and the artist comes from yt-dlp's artist field or the channel.
 */
export function videoTrackInfo(title: string, extra: { artist?: string; channel?: string } = {}): { title: string; artist?: string } {
  const clean = cleanVideoTitle(title) || title.trim();
  const parts = clean.split(SEPARATOR);
  if (parts.length === 2 && parts[0] && parts[1]) return { artist: parts[0].trim(), title: parts[1].trim() };
  const artist = extra.artist?.trim() || channelArtist(extra.channel);
  return artist ? { title: clean, artist } : { title: clean };
}
