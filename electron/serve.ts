// Pure helpers for the desktop app's main process (electron/main.ts): which file a dojo:// address serves,
// its content type, and the CORS headers the cloud sources need. No Electron import, so Vitest can run them.
import { extname, isAbsolute, join, relative, resolve } from 'node:path';

/** The app's own scheme and host: every page, script and the YouTube helper are served from dojo://app/. */
export const SCHEME = 'dojo';
export const HOST = 'app';
export const ORIGIN = `${SCHEME}://${HOST}`;
/** Where the renderer asks the YouTube helper, as in `npm run dev`. */
export const HELPER_PREFIX = '/__yt';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
};

export const typeFor = (file: string): string => TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';

/** The built file for a dojo://app path, or null when the path would leave `root` (or isn't a file name at all). */
export function fileFor(root: string, pathname: string): string | null {
  let path: string;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (path.includes('\0')) return null;
  if (path === '' || path.endsWith('/')) path += 'index.html';
  const base = resolve(root);
  const file = resolve(join(base, path));
  const rel = relative(base, file);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return null;
  return file;
}

/** The cloud and lookup services the renderer calls straight from the page (CSP connect-src in index.html). */
export const CORS_HOSTS = ['https://app.koofr.net/*', 'https://musicbrainz.org/*'];

/**
 * Response headers for a call from dojo://app to a cloud service. Those services answer the website's own
 * origin; a custom scheme's origin isn't on their lists, so the app answers for them, for its own page only.
 * `null` leaves the response alone (a call from anywhere else).
 */
export function corsFor(
  origin: string | undefined,
  headers: Record<string, string[]>,
  method: string,
): { headers: Record<string, string[]>; statusLine?: string } | null {
  if (origin !== ORIGIN) return null;
  const out: Record<string, string[]> = {};
  for (const [name, value] of Object.entries(headers)) {
    if (!name.toLowerCase().startsWith('access-control-')) out[name] = value;
  }
  out['Access-Control-Allow-Origin'] = [ORIGIN];
  out['Access-Control-Allow-Credentials'] = ['true'];
  out['Access-Control-Allow-Headers'] = ['*, Authorization'];
  out['Access-Control-Allow-Methods'] = ['GET, POST, PUT, DELETE, OPTIONS'];
  out['Access-Control-Expose-Headers'] = ['*'];
  // A preflight the service turned down (it doesn't know the origin) still passes.
  return method === 'OPTIONS' ? { headers: out, statusLine: 'HTTP/1.1 204 No Content' } : { headers: out };
}
