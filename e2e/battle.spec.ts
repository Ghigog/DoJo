import { expect, test } from '@playwright/test';
import { Dojo } from './dojo';

const battle = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).__dojo.battle);

test.describe('Battle', () => {
  test('B sets up a battle: the opener plays, picks the other\'s track, and a Nasty on their turn costs a life', async ({ page }) => {
    const dojo = await Dojo.open(page, { query: '&battle-coin=A' });
    await page.keyboard.press('b');
    const card = page.locator('.dojo-battle-modal');
    await expect(card).toBeVisible();
    await page.locator('.dojo-battle-input').nth(0).fill('Nico');
    await page.locator('.dojo-battle-input').nth(1).fill('Dad');
    await page.keyboard.press('Enter');
    await expect(card).toBeHidden();
    await expect(page.locator('.dojo-battle-score')).toBeVisible();
    await expect(page.locator('.dojo-tricks-score')).toBeHidden();
    // Sync waits for the mixer's turn.
    await expect(page.locator('[data-coach="B:sync"]')).toBeDisabled();

    // Nico opens on deck A; once it plays, the pick card is up for Dad's next track.
    await dojo.play('A');
    await expect(page.locator('.dojo-battle-card[data-kind="pick"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.dojo-battle-title')).toHaveText("Nico: pick Dad's next track");
    // Space doesn't stop the music under the card; ↓ / Enter give a track.
    await page.keyboard.press('Space');
    expect(await page.evaluate(() => (window as any).__dojo.snap.decks.A.playing)).toBe(true);
    await page.keyboard.press('Enter');
    await expect(page.locator('.dojo-battle-card[data-kind="handover"]')).toBeVisible();
    const pick = (await battle(page)).pick.title as string;
    await expect(page.locator('.dojo-deck[data-deck="B"] .dojo-deck-track')).toHaveText(pick, { ignoreCase: true, timeout: 20_000 });
    await page.keyboard.press('Enter');
    await expect(card).toBeHidden();
    expect((await battle(page)).phase).toBe('mix');
    await expect(page.locator('.dojo-battle-turn')).toContainText('Dad: mix it in');
    await expect(page.locator('[data-coach="B:sync"]')).toBeEnabled({ timeout: 20_000 });

    // Dad slams his track in unmatched with both basses up: a Nasty, one life gone, his deck parked at the top.
    await page.waitForFunction(() => (window as any).__dojo.snap.decks.B.bpm, null, { timeout: 30_000 });
    await dojo.play('B');
    await page.waitForFunction(() => (window as any).__dojo.battle.players.B.lives === 2, null, { timeout: 20_000 });
    const v = await battle(page);
    expect(v.phase).toBe('mix');
    expect(['minging', 'rank']).toContain(v.nasty.id);
    expect(await page.evaluate(() => (window as any).__dojo.snap.decks.B.playing)).toBe(false);
    await expect(page.locator('.dojo-battle-turn')).toHaveAttribute('data-nasty', '');

    // B again ends the battle: free play is back.
    await page.keyboard.press('b');
    await expect(page.locator('.dojo-battle-score')).toBeHidden();
    await expect(page.locator('.dojo-tricks-score')).toBeVisible();
  });
});
