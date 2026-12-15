// DoJo's desktop app (Windows and Mac): the same app as the website, built with `vite build --mode desktop`
// (dist-desktop/) and served from dojo://app/, plus the YouTube helper that `npm run dev` runs, so the
// crate's Stream button works here too. yt-dlp isn't shipped: the helper uses one on PATH or fetches the
// official build on first use (scripts/yt-dlp-install.ts), into the app's own data folder.
import { app, BrowserWindow, protocol, session, shell } from 'electron';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createYouTubeHelper } from '../scripts/youtube-helper.ts';
import { ensureYtDlp } from '../scripts/yt-dlp-install.ts';
import { HELPER_HEADER } from '../src/cloud/youtube/links.ts';
import { CORS_HOSTS, HELPER_PREFIX, HOST, ORIGIN, SCHEME, corsFor, fileFor, typeFor } from './serve.ts';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', 'dist-desktop');
/** Only the app's own page gets through to the helper's local port: other programs on this machine don't. */
const TOKEN = randomBytes(24).toString('hex');
const TOKEN_HEADER = 'x-dojo-desktop';

// A standard, secure scheme: one fixed origin (so localStorage and the track cache survive restarts),
// a secure context (AudioWorklet, output devices) and fetch/streams for the YouTube helper.
protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, codeCache: true } },
]);

if (!app.requestSingleInstanceLock()) app.quit();

const log = (message: string) => console.log(message.trim());

/** The YouTube helper on a private local port; resolves to that port. */
function startHelper(): Promise<number> {
  const data = app.getPath('userData');
  const helper = createYouTubeHelper({
    bin: () => ensureYtDlp({ dir: join(data, 'yt-dlp'), log }),
    cacheDir: join(data, 'youtube'),
    log,
  });
  // Find or fetch yt-dlp now, so the first paste doesn't wait for a download.
  helper.binary().catch((err: Error) => log(err.message));
  const server = createServer((req, res) => {
    if (req.headers[TOKEN_HEADER] !== TOKEN) {
      res.writeHead(403).end();
      return;
    }
    req.url = (req.url ?? '/').slice(HELPER_PREFIX.length) || '/';
    void helper.handle(req, res);
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port)));
}

async function serve(request: Request, helperPort: Promise<number>): Promise<Response> {
  const url = new URL(request.url);
  if (url.host !== HOST) return new Response('Not found', { status: 404 });
  if (url.pathname === HELPER_PREFIX || url.pathname.startsWith(`${HELPER_PREFIX}/`)) {
    const port = await helperPort;
    const headers: Record<string, string> = { [TOKEN_HEADER]: TOKEN };
    const helperHeader = request.headers.get(HELPER_HEADER);
    if (helperHeader) headers[HELPER_HEADER] = helperHeader;
    const range = request.headers.get('range');
    if (range) headers.range = range;
    // Node's own fetch, not Chromium's: the helper's same-origin check reads no Sec-Fetch headers from it.
    const res = await fetch(`http://127.0.0.1:${port}${url.pathname}${url.search}`, {
      method: request.method,
      headers,
      signal: request.signal,
    });
    return new Response(res.body, { status: res.status, headers: res.headers });
  }
  const file = fileFor(ROOT, url.pathname);
  if (!file) return new Response('Not found', { status: 404 });
  try {
    return new Response(await readFile(file), { headers: { 'content-type': typeFor(file) } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 760,
    minHeight: 560,
    title: 'DoJo',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  // Links out of the app (a cloud service's help page, say) open in the browser; the window stays DoJo.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${ORIGIN}/`)) event.preventDefault();
  });
  void win.loadURL(`${ORIGIN}/index.html`);
  return win;
}

app.on('second-instance', () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.on('window-all-closed', () => app.quit());

void app.whenReady().then(() => {
  const helperPort = startHelper();
  protocol.handle(SCHEME, (request) => serve(request, helperPort));
  // Koofr and MusicBrainz answer the website's origin; for the app's own page the app answers for them.
  session.defaultSession.webRequest.onHeadersReceived({ urls: CORS_HOSTS }, (details, callback) => {
    const from = details.webContents?.getURL();
    const origin = from?.startsWith(`${ORIGIN}/`) ? ORIGIN : undefined;
    const fixed = corsFor(origin, details.responseHeaders ?? {}, details.method);
    callback(fixed ? { responseHeaders: fixed.headers, statusLine: fixed.statusLine } : {});
  });
  // The app's own page gets what it asks for, said outright rather than left to Electron's defaults: above
  // all the audio devices ('media', 'speaker-selection'), so the mixer's pickers list every output by name
  // and each mix plays on its chosen one. Any other origin gets nothing.
  const ours = (origin: string | undefined) => Boolean(origin && (origin === ORIGIN || origin.startsWith(`${ORIGIN}/`)));
  session.defaultSession.setPermissionCheckHandler((_contents, _permission, origin) => ours(origin));
  session.defaultSession.setPermissionRequestHandler((contents, _permission, callback) => callback(ours(contents.getURL())));
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
