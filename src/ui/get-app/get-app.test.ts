import { describe, expect, it } from 'vitest';
import { DOWNLOADS, RELEASES, createGetApp, desktopOs } from './get-app';

const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const WIN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('desktopOs', () => {
  it('knows a Mac and a Windows PC', () => {
    expect(desktopOs({ platform: 'MacIntel', userAgent: MAC_UA, maxTouchPoints: 0 })).toBe('mac');
    expect(desktopOs({ userAgentData: { platform: 'macOS' }, platform: 'MacIntel' })).toBe('mac');
    expect(desktopOs({ platform: 'Win32', userAgent: WIN_UA })).toBe('windows');
    expect(desktopOs({ userAgentData: { platform: 'Windows' } })).toBe('windows');
  });
  it('offers nothing to phones, tablets, Linux or ChromeOS', () => {
    expect(desktopOs({ platform: 'MacIntel', userAgent: MAC_UA, maxTouchPoints: 5 })).toBeNull(); // iPad
    expect(desktopOs({ platform: 'iPhone', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)' })).toBeNull();
    expect(desktopOs({ userAgentData: { platform: 'Android' }, platform: 'Linux armv8l' })).toBeNull();
    expect(desktopOs({ platform: 'Linux x86_64', userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' })).toBeNull();
    expect(desktopOs({ userAgentData: { platform: 'Chrome OS' }, userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)' })).toBeNull();
    expect(desktopOs({})).toBeNull();
  });
});

describe('createGetApp', () => {
  it('wraps the logo and links the download for this machine with how to open it', () => {
    const mark = document.createElement('div');
    const { el, link } = createGetApp({ mark, os: 'mac' });
    expect(el.firstElementChild).toBe(mark);
    expect(link.href).toBe(`${RELEASES}/${DOWNLOADS.mac.file}`);
    expect(link.textContent).toBe('Download for Mac');
    expect(el.textContent).toContain('Open Anyway');
    expect(createGetApp({ mark: document.createElement('div'), os: 'windows' }).link.href).toMatch(/DoJo-windows\.exe$/);
  });
});
