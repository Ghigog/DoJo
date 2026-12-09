/**
 * YouTube link parsing, shared by the browser source and the dev-server helper
 * (scripts/youtube-helper.ts), so both accept exactly the same ids.
 */

export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
/** Playlist ids: PL…, OLAK5uy_…, UU…, FL…, LL and friends. */
export const PLAYLIST_ID = /^[A-Za-z0-9_-]{2,64}$/;

/** Sent with every helper request; a cross-site page can't add it without a preflight, which the helper never answers. */
export const HELPER_HEADER = 'x-dojo-youtube';

export type YouTubeLink = { kind: 'video'; id: string } | { kind: 'playlist'; id: string };

const HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtube-nocookie.com',
]);

/**
 * A pasted video or playlist link, or a bare video id. A watch link that also names a
 * playlist opens the playlist, except auto-generated mixes (RD…), which open the video.
 */
export function parseYouTubeLink(text: string): YouTubeLink | null {
  const raw = text.trim();
  if (VIDEO_ID.test(raw)) return { kind: 'video', id: raw };
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  if (!HOSTS.has(host)) return null;

  const list = url.searchParams.get('list');
  const segs = url.pathname.split('/').filter(Boolean);
  let video: string | null = null;
  if (host === 'youtu.be') video = segs[0] ?? null;
  else if (segs[0] === 'watch') video = url.searchParams.get('v');
  else if (['shorts', 'embed', 'live', 'v'].includes(segs[0] ?? '')) video = segs[1] ?? null;

  if (list && PLAYLIST_ID.test(list) && !list.startsWith('RD')) return { kind: 'playlist', id: list };
  if (video && VIDEO_ID.test(video)) return { kind: 'video', id: video };
  return null;
}

/** The source path for a link: "/video/<id>" or "/playlist/<id>". */
export function linkPath(link: YouTubeLink): string {
  return `/${link.kind}/${link.id}`;
}

/** The video id at the end of a file path ("/playlist/PL…/<videoId>" or "/video/<id>/<id>"). */
export function videoIdOf(path: string): string | null {
  const last = path.split('/').filter(Boolean).pop() ?? '';
  return VIDEO_ID.test(last) ? last : null;
}

/** "3:07", "1:02:05"; '' for an unknown length. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '';
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
