// Renders the favicon and touch icons from the coach builder, with literal colours taken
// from tokens.css (a favicon can't read CSS variables). Run after changing the coach or
// the colour tokens:  node scripts/render-icons.ts
// PNGs need Playwright's Chromium (preinstalled in the cloud dev box; not a dependency).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  ICON_16,
  ICON_32,
  ICON_LARGE,
  headIconSvg,
  paletteFromTokens,
} from '../src/ui/character/coach-svg.ts';

const root = new URL('../', import.meta.url);
const palette = paletteFromTokens(readFileSync(new URL('src/styles/tokens.css', root), 'utf8'));
const ground = /--color-ground\s*:\s*(#[0-9a-fA-F]{6})/.exec(
  readFileSync(new URL('src/styles/tokens.css', root), 'utf8'),
)![1].toUpperCase();

// The SVG favicon uses the 16 px preset: thick ink and the mini face, so it reads in a tab.
writeFileSync(new URL('public/favicon.svg', root), headIconSvg(ICON_16, palette));

const pngs: [string, string, number][] = [
  ['public/favicon-32.png', headIconSvg(ICON_32, palette, 32), 32],
  // iOS fills transparency with black, so the touch icon sits on the paper ground.
  ['public/apple-touch-icon.png', headIconSvg(ICON_LARGE, palette, 180, ground), 180],
];

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [file, svg, size] of pngs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${svg}</body></html>`,
  );
  const buf = await page.locator('svg').screenshot({ omitBackground: true });
  writeFileSync(new URL(file, root), buf);
}
await browser.close();
console.log('Wrote public/favicon.svg, favicon-32.png, apple-touch-icon.png');
