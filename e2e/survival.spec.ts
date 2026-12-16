import { expect, test } from '@playwright/test';
import { Dojo } from './dojo';

test.describe('Survival', () => {
  test('V starts a set: the clock waits for Play, then the goal rises and the meter counts', async ({ page }) => {
    const dojo = await Dojo.open(page);
    const meter = page.locator('.dojo-survival');
    await page.keyboard.press('v');
    await expect(page.locator('.app-survival')).toHaveAttribute('aria-pressed', 'true');
    await expect(meter).toHaveAttribute('data-state', 'waiting');
    await expect(page.locator('.dojo-tricks-score')).toBeHidden();
    await dojo.play('A');
    await expect(meter).toHaveAttribute('data-state', 'safe');
    await expect(page.locator('.dojo-survival-time')).toHaveText(/^0:0[2-9]$/, { timeout: 10_000 });
    await expect(page.locator('.dojo-survival-read')).not.toHaveText('0/0');
    // V again ends it: the set score is back.
    await page.keyboard.press('v');
    await expect(meter).toBeHidden();
    await expect(page.locator('.dojo-tricks-score')).toBeVisible();
  });

  test('Under half the goal too long: the music stops and the card says how long the set lasted', async ({ page }) => {
    const dojo = await Dojo.open(page, { query: '&survival-fast' });
    await page.keyboard.press('v');
    await dojo.play('A');
    await expect(page.locator('.dojo-survival')).toHaveAttribute('data-state', 'danger', { timeout: 10_000 });
    const card = page.locator('.dojo-survival-out');
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.dojo-survival-out-time')).toHaveText(/^0:0[5-9]$/);
    expect(await page.evaluate(() => (window as any).__dojo.snap.decks.A.playing)).toBe(false);
    // Space doesn't play under the card; Enter goes again, waiting for Play.
    await page.keyboard.press('Space');
    expect(await page.evaluate(() => (window as any).__dojo.snap.decks.A.playing)).toBe(false);
    await page.keyboard.press('Enter');
    await expect(card).toBeHidden();
    await expect(page.locator('.dojo-survival')).toHaveAttribute('data-state', 'waiting');
    // Esc on the next card goes back to free play.
    await dojo.play('A');
    await expect(card).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(page.locator('.dojo-survival')).toBeHidden();
  });
});
