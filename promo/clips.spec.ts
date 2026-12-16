/** The promo clips, filmed in the real app (PROMO_FORMAT picks the size), each into /tmp/promo/<clip>-<format>. */
import { expect, test, type Page } from '@playwright/test';
import { openPromo, startFilm } from './rec';
import type { Dojo, Deck } from '../e2e/dojo';
import { grabRecord, matchTempoByHand, nudgeIntoLine, phase, playOnBeat, snapEq, snapFader, untilBeatNo, SETTLE_MS } from '../e2e/moves';
import { playLesson } from './lesson-play';

const FORMAT = process.env.PROMO_FORMAT ?? '16x9';
const out = (clip: string) => `/tmp/promo/${clip}-${FORMAT}`;
const T = '/home/user/promo/tracks';
const TRACKS = [`${T}/DoJo Demo - Night Bus.wav`, `${T}/DoJo Demo - Paper Moon.wav`];

async function push(dojo: Dojo, deck: Deck, ms: number) {
  const box = (await dojo.control(`${deck}:disc`).boundingBox())!;
  await dojo.page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
  const px = ms / 1.5;
  const steps = Math.max(1, Math.ceil(Math.abs(px) / 6));
  for (let i = 0; i < steps; i++) {
    await dojo.page.mouse.wheel(0, px / steps);
    await dojo.page.waitForTimeout(16);
  }
}

const HEAD = ['.app-pops', '.dojo-character'];

test('kat', async ({ page }) => {
  const dojo = await openPromo(page, TRACKS);
  const { m, finish } = await startFilm(page, out('kat'));
  await page.keyboard.press('Alt+KeyA');
  await snapEq(dojo, 'B', 'low', 'down');
  await m.at('start');
  await dojo.control('A:play').hover();
  await page.waitForTimeout(400);
  await m.at('playA');
  await dojo.play('A');
  await dojo.waitBeats('A', 3);
  await dojo.control('B:sync').hover();
  await page.waitForTimeout(500);
  await m.at('syncB');
  await dojo.sync('B');
  await dojo.waitBeats('A', 2);
  await m.at('playB');
  await playOnBeat(dojo, 'B', 4);
  await page.waitForTimeout(SETTLE_MS);
  await nudgeIntoLine(dojo, 1 / 80);
  await m.at('nudged');
  await page.waitForFunction(() => /Synced/i.test(document.querySelector('.app-sync')?.textContent ?? ''), null, { timeout: 6_000 }).catch(() => console.log('NO SYNCED'));
  await m.at('synced');
  await dojo.waitBeats('A', 2);
  await dojo.control('crossfader').hover();
  await m.rect('xfader', '@crossfader');
  const lag = await dojo.inputLag();
  await dojo.untilBeat('A', 4, { leadMs: lag + 2000, minBeats: 2 });
  await m.at('preKat');
  await dojo.untilBeat('A', 4, { leadMs: lag, minBeats: 1 });
  await page.keyboard.down('Alt'); await page.keyboard.press('KeyD'); await page.keyboard.up('Alt');
  await m.at('kat');
  await page.waitForTimeout(600);
  await m.rect('card', ...HEAD);
  await dojo.waitBeats('A', 3);
  await dojo.untilBeat('A', 4, { leadMs: lag, minBeats: 0.5 });
  await snapEq(dojo, 'B', 'low', 'up');
  await m.at('bassIn');
  await dojo.waitBeats('A', 12);
  await m.at('end');
  const stars = await dojo.stars('kat');
  await finish({ ok: stars === 3, stars });
});

test('marsta', async ({ page }) => {
  const dojo = await openPromo(page, TRACKS);
  await snapFader(dojo, 'B', 'down');
  await dojo.select('B');
  await dojo.press('Alt+KeyN');
  const { m, finish } = await startFilm(page, out('marsta'));
  await dojo.control('A:play').hover();
  await page.waitForTimeout(400);
  await m.at('playA');
  await dojo.play('A');
  await dojo.waitBeats('A', 3);
  await m.rect('tempo', '@B:tempo', '@B:badge');
  await m.at('tempo');
  await matchTempoByHand(dojo);
  await m.at('matched');
  await page.waitForTimeout(500);
  await m.at('playB');
  await playOnBeat(dojo, 'B', 4, 90);
  await page.waitForTimeout(3000);
  await m.rect('disc', '@B:disc', '@B:badge');
  await m.at('push');
  const beatMs = await page.evaluate(() => beatSecs('A') * 1000);
  for (let i = 0; i < 5; i++) {
    const gap = (await phase(dojo)) * beatMs;
    if (Math.abs(gap) < 6) break;
    await push(dojo, 'B', -gap);
    await page.waitForTimeout(800);
  }
  await m.at('lined');
  await dojo.waitBeats('A', 6);
  await m.at('up');
  await snapFader(dojo, 'B', 'up');
  await dojo.expectTrick('marsta', 1, 12_000).catch(() => console.log('NO MARSTA'));
  await m.at('landed');
  await page.waitForTimeout(400);
  await m.rect('card', ...HEAD);
  await dojo.waitBeats('A', 10);
  await m.at('end');
  await finish({ ok: (await dojo.stars('marsta')) > 0, stars: await dojo.stars('marsta') });
});

const callOf = (page: Page) => page.evaluate(() => (window as any).__dojo.call);

test('call', async ({ page }) => {
  const dojo = await openPromo(page, TRACKS, { random0: true, calls: true });
  await snapEq(dojo, 'B', 'low', 'down');
  await dojo.sync('B');
  const { m, finish } = await startFilm(page, out('call'));
  await dojo.control('A:play').hover();
  await page.waitForTimeout(300);
  await m.at('playA');
  await dojo.play('A');
  await page.waitForTimeout(SETTLE_MS);
  await page.locator('.app-header .dojo-character, header .dojo-character').first().hover({ force: true });
  await page.waitForTimeout(500);
  await m.at('tap');
  await page.locator('.app-header .dojo-character, header .dojo-character').first().click({ force: true });
  await expect.poll(async () => (await callOf(page))?.status, { timeout: 10_000 }).toBe('open');
  await page.waitForTimeout(300);
  await m.rect('call', '.dojo-coach-call', '.dojo-character');
  await dojo.waitBeats('A', 4);
  await m.at('drop');
  await playOnBeat(dojo, 'B', 4);
  await dojo.expectTrick('drop', 1, 5_000);
  await m.at('dropped');
  await page.waitForTimeout(500);
  await m.rect('card', ...HEAD);
  await expect.poll(async () => (await callOf(page))?.call?.id, { timeout: 20_000, intervals: [300] }).toBe('backwud');
  await m.at('combo');
  await page.waitForTimeout(400);
  await m.rect('call2', '.dojo-coach-call', '.dojo-character');
  await dojo.waitBeats('B', 12);
  await m.at('end');
  await finish({ ok: (await dojo.stars('drop')) > 0 });
});

test('lesson', async ({ page }) => {
  const r = (key: string, stars: number) => [key, { key, tries: 1, landed: true, mods: [], stars }];
  const results = Object.fromEntries([
    r('basics:play', 3), r('basics:faders', 3), r('basics:eq', 3), r('basics:record', 3), r('basics:tempo', 3),
    r('raida', 2), r('blenda', 2), r('drop', 3),
  ]);
  const dojo = await openPromo(page, TRACKS, { storage: { 'dojo.tutorial.v2': JSON.stringify({ lesson: 8, results }) } });
  await dojo.play('A');
  await page.waitForTimeout(6500);
  const { m, finish } = await startFilm(page, out('lesson'));
  await m.at('start');
  await page.locator('.dojo-tutorial-toggle').hover();
  await page.waitForTimeout(500);
  // Every change of the coach's view, marked for the edit.
  let watching = true;
  const watch = (async () => {
    let last = '';
    while (watching) {
      const v = await page.evaluate(() => (window as any).__dojo.tutor).catch(() => null);
      const k = v ? (v.card ? `card:${v.card.kind}` : `step:${v.stepId}`) : 'off';
      if (k !== last) { last = k; await m.at(`${k}@${Object.keys(m.marks).length}`); }
      await page.waitForTimeout(150);
    }
  })();
  const res = await playLesson(dojo, 'fade', 5, 8);
  console.log(JSON.stringify(res));
  await m.at('result');
  await page.waitForTimeout(1500);
  await m.rect('bubble', '.dojo-tutorial', '.dojo-character');
  await page.waitForTimeout(1500);
  await page.locator('.dojo-tutorial-card-ok').click({ timeout: 3000 }).catch(() => {});
  await m.at('closed');
  await page.waitForTimeout(3000);
  await m.rect('coach', '.dojo-character');
  await page.waitForTimeout(2000);
  await m.at('end');
  watching = false; await watch;
  await finish({ ok: !!res.result, res });
});

test('crate', async ({ page }) => {
  const dojo = await openPromo(page, []);
  const browse = (d: Deck) => page.locator(`.dojo-deck[data-deck="${d}"] .dojo-deck-browse`).first();
  await browse('A').click();
  const fc = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^Local/ }).first().click();
  await (await fc).setFiles('/home/user/promo/crate');
  await page.waitForFunction(() => {
    const st = document.querySelector('.dojo-crate[data-side="A"] .dojo-crate-stack');
    return st && /6 albums/.test(st.getAttribute('aria-label') ?? '') && !document.querySelector('.dojo-crate[data-side="A"]')?.textContent?.match(/Reading|Filling|Finding/);
  }, null, { timeout: 120_000 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  const { m, finish } = await startFilm(page, out('crate'));
  const pick = async (d: Deck, album: string, track: string, tag: string, last = false) => {
    await browse(d).hover({ force: true });
    await page.waitForTimeout(300);
    await browse(d).click({ force: true });
    await page.waitForTimeout(700);
    await m.at(`${tag}-open`);
    await m.rect(`${tag}-crate`, `.dojo-crate[data-side="${d}"] .dojo-crate-stack`, `.dojo-crate[data-side="${d}"] .dojo-crate-sleeve`);
    const st = (await page.locator(`.dojo-crate[data-side="${d}"] .dojo-crate-stack`).boundingBox())!;
    const at = (f: number) => page.mouse.move(st.x + st.width / 2, st.y + st.height * f);
    for (let i = 0; i <= 24; i++) { await at(0.05 + (0.9 * i) / 24); await page.waitForTimeout(45); }
    for (let i = 24; i >= 0; i--) {
      await at(0.05 + (0.9 * i) / 24);
      await page.waitForTimeout(70);
      const label = await page.evaluate((side) => {
        const s = document.querySelector(`.dojo-crate[data-side="${side}"] .dojo-crate-stack`)!;
        return document.getElementById(s.getAttribute('aria-activedescendant') ?? '')?.getAttribute('aria-label') ?? '';
      }, d);
      if (label.includes(album)) break;
    }
    await page.waitForTimeout(400);
    await page.mouse.down(); await page.mouse.up();
    await page.waitForTimeout(1100);
    await m.at(`${tag}-pulled`);
    await m.rect(`${tag}-sleeve`, `.dojo-crate[data-side="${d}"] .dojo-crate-sleeve`, `.dojo-crate[data-side="${d}"] .dojo-crate-tapebox`);
    // The tape box raises the tape nearest the pointer's height: first track at the top, last at the bottom.
    const tb = (await page.locator(`.dojo-crate[data-side="${d}"] .dojo-crate-tapebox`).boundingBox())!;
    const f = last ? 0.85 : 0.15;
    for (let i = 0; i <= 6; i++) { await page.mouse.move(tb.x + tb.width * 0.5, tb.y + tb.height * (0.5 + (f - 0.5) * i / 6)); await page.waitForTimeout(50); }
    await page.waitForTimeout(450);
    await page.mouse.down(); await page.mouse.up();
    await m.at(`${tag}-load`);
    await page.waitForFunction(([side, t]) => (document.querySelector(`.dojo-deck[data-deck="${side}"]`)?.textContent ?? '').toLowerCase().includes(t.toLowerCase()) && !!(window as any).__dojo?.snap?.decks?.[side]?.bpm, [d, track], { timeout: 60_000 }).catch(() => console.log('NOT LOADED', track));
    await m.at(`${tag}-loaded`);
    await m.rect(`${tag}-deck`, `.dojo-deck[data-deck="${d}"]`);
  };
  await pick('A', 'Night Shift', 'Night Bus', 'a', true);
  await page.waitForTimeout(1200);
  await dojo.control('A:play').hover();
  await page.waitForTimeout(300);
  await dojo.play('A');
  await m.at('playA');
  await page.waitForTimeout(1500);
  await pick('B', 'Low Tide', 'Saltwater', 'b');
  await page.waitForTimeout(1500);
  await pick('B', 'Concrete Garden', 'Rebar', 'c');
  await page.waitForTimeout(4000);
  await m.at('end');
  await finish({ ok: true });
});
