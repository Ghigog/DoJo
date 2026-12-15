import './get-app.css';

/** The desktop apps on GitHub Releases: `latest/download` always points at the newest build (.github/workflows/desktop.yml). */
export const RELEASES = 'https://github.com/Ghigog/DoJo/releases/latest/download';
export const DOWNLOADS = {
  mac: { file: 'DoJo-mac.dmg', label: 'Mac', how: 'First open: System Settings › Privacy & Security › Open Anyway.' },
  windows: { file: 'DoJo-windows.exe', label: 'Windows', how: 'If Windows warns you: More info › Run anyway.' },
} as const;
export type DesktopOs = keyof typeof DOWNLOADS;

/** What the browser says about the machine it runs on (`navigator`'s fields, so tests can pass their own). */
export interface Platform {
  userAgentData?: { platform?: string } | null;
  platform?: string;
  userAgent?: string;
  maxTouchPoints?: number;
}

/** Mac or Windows, or null for anything else (phones, tablets, Linux, ChromeOS): there's no app for those. */
export function desktopOs(nav: Platform): DesktopOs | null {
  const said = `${nav.userAgentData?.platform ?? ''} ${nav.platform ?? ''} ${nav.userAgent ?? ''}`;
  if (/android|iphone|ipad|ipod|cros/i.test(said)) return null;
  if (/win/i.test(said)) return 'windows';
  if (/mac/i.test(said)) {
    // iPadOS Safari calls itself a Mac; a touch screen gives it away.
    return (nav.maxTouchPoints ?? 0) > 1 ? null : 'mac';
  }
  return null;
}

const DOWNLOAD_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M6.5 10 12 15.5 17.5 10"/><path d="M4 20h16"/></svg>';

/**
 * The desktop app's download card (Nico: a little download button when you hover over the DoJo logo). It wraps
 * the logo: hovering it, or tabbing to the link, drops the card under the logo with the download for this
 * machine and the one line it takes to open an unsigned app. Mouse screens only (layout.css hides it elsewhere).
 */
export function createGetApp(options: { mark: HTMLElement; os: DesktopOs }) {
  const { os } = options;
  const download = DOWNLOADS[os];
  const el = document.createElement('div');
  el.className = 'dojo-get-app';
  el.dataset.os = os;
  const card = document.createElement('div');
  card.className = 'dojo-get-app-card';
  const link = document.createElement('a');
  link.className = 'dojo-get-app-link';
  link.href = `${RELEASES}/${download.file}`;
  link.setAttribute('download', '');
  link.innerHTML = `${DOWNLOAD_ICON}<span>Download for ${download.label}</span>`;
  const how = document.createElement('p');
  how.className = 'dojo-get-app-how';
  how.textContent = download.how;
  card.append(link, how);
  el.append(options.mark, card);
  return { el, link };
}
