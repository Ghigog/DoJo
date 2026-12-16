import { expect, test, type Page } from '@playwright/test';

/** What the decks are doing, from the app's last snapshot: playing, beat, and the kicks' gap in ms while both play. */
const decks = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__dojo.snap;
    const beat = (d: any) => (d.bpm ? ((d.position - d.beatOffset) * d.bpm) / 60 : null);
    const a = s.decks.A;
    const b = s.decks.B;
    let gapMs: number | null = null;
    if (a.playing && b.playing && a.bpm && b.bpm) {
      const d = beat(b)! - beat(a)!;
      gapMs = (d - Math.round(d)) * (60 / (a.bpm * (1 + a.tempo / 100))) * 1000;
    }
    return { a: a.playing as boolean, b: b.playing as boolean, beatA: beat(a), beatB: beat(b), gapMs, xf: s.crossfader as number };
  });
const line = (page: Page) => page.locator('.dojo-auto-mix-status span').textContent();

test('Auto mix: P puts the coach’s shades on, he plays a sample and mixes the next one in on a section, kicks together', async ({ page }) => {
  test.setTimeout(360_000);
  await page.goto('/?e2e');
  await page.mouse.click(5, 5); // a first gesture unlocks audio
  await page.keyboard.press('p');
  await expect(page.locator('.app-coach .coach-shades')).toBeVisible();
  await expect(page.locator('.app-auto-mix:not(.app-survival, .app-battle)')).toHaveAttribute('aria-pressed', 'true');
  // A sample goes on deck A and the next one waits on deck B.
  await expect.poll(async () => (await decks(page)).a, { timeout: 30_000 }).toBe(true);
  await expect.poll(() => line(page), { timeout: 30_000 }).toMatch(/ in \d+ bars?$/);
  // The new track starts on the first beat of a section of the old one.
  await expect.poll(async () => (await decks(page)).b, { timeout: 240_000, intervals: [100] }).toBe(true);
  const start = await decks(page);
  expect(Math.round(start.beatA!) % 32).toBe(0);
  expect(Math.abs(start.beatA! - Math.round(start.beatA!))).toBeLessThan(0.2);
  expect(await line(page)).toMatch(/ into /);
  // Held nudges keep the kicks together while both play.
  await page.waitForTimeout(3000);
  const gaps: number[] = [];
  for (let i = 0; i < 20; i++) {
    const now = await decks(page);
    if (now.gapMs !== null) gaps.push(Math.abs(now.gapMs));
    await page.waitForTimeout(500);
  }
  expect(gaps.length).toBeGreaterThan(5);
  expect(Math.max(...gaps), gaps.map((g) => g.toFixed(0)).join(' ')).toBeLessThan(25);
  // The old track stops, and the coach picks the one after.
  await expect.poll(async () => (await decks(page)).a, { timeout: 60_000 }).toBe(false);
  await expect.poll(() => line(page), { timeout: 30_000 }).toMatch(/ in \d+ bars?$/);
  // Nothing scored meanwhile.
  await expect(page.locator('.dojo-tricks-points')).toHaveText('0');
});

test('Auto mix: a touch on the mixer hands the mix back, the music playing on', async ({ page }) => {
  await page.goto('/?e2e');
  await page.mouse.click(5, 5);
  await page.locator('.app-auto-mix:not(.app-survival, .app-battle)').click();
  await expect.poll(async () => (await decks(page)).a, { timeout: 30_000 }).toBe(true);
  await expect(page.locator('.app-coach .coach-shades')).toBeVisible();
  await page.locator('[data-coach="crossfader"]').click();
  await expect(page.locator('.app-coach .coach-shades')).toHaveCount(0);
  await expect(page.locator('.dojo-auto-mix-status')).toBeHidden();
  await expect(page.locator('.app-auto-mix:not(.app-survival, .app-battle)')).toHaveAttribute('aria-pressed', 'false');
  expect((await decks(page)).a).toBe(true);
  // P takes it again.
  await page.keyboard.press('p');
  await expect(page.locator('.app-coach .coach-shades')).toBeVisible();
});
