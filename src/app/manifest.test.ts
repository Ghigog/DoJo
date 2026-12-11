import { describe, expect, it } from 'vitest';
import tokens from '../styles/tokens.css?raw';
import manifestText from '../../public/manifest.webmanifest?raw';
import indexHtml from '../../index.html?raw';

// The manifest and index.html can't read CSS variables, so their colours are literal copies of tokens.
function token(name: string): string {
  const m = new RegExp(`--${name}\\s*:\\s*(#[0-9a-fA-F]{6})`).exec(tokens);
  if (!m) throw new Error(`no ${name} in tokens.css`);
  return m[1].toLowerCase();
}

describe('web app manifest', () => {
  const manifest = JSON.parse(manifestText) as Record<string, unknown> & {
    icons: { src: string; sizes: string; purpose: string }[];
  };

  it('installs as a full-screen app with no browser bar', () => {
    expect(manifest.display).toBe('fullscreen');
    expect(manifest.start_url).toBe('/');
    expect(manifest.short_name).toBe('DoJo');
  });

  it('has the 192 and 512 icons Chrome needs, plus a maskable one', () => {
    const sizes = manifest.icons.filter((i) => i.purpose === 'any').map((i) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });

  it('keeps its colours in sync with tokens.css', () => {
    expect(manifest.background_color).toBe(token('color-ground'));
    expect(manifest.theme_color).toBe(token('color-ink'));
    expect(indexHtml).toContain(`<meta name="theme-color" content="${token('color-ink')}" />`);
  });

  it('is linked from index.html', () => {
    expect(indexHtml).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
  });
});
