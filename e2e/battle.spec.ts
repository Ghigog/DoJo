import { expect, test } from '@playwright/test';
import { Dojo } from './dojo';

const battle = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).__dojo.battle);

test.describe('Battle', () => {
  test('B sets up a club battle: each DJ picks their own track, and a Nasty gets boos', async ({ page }) => {
    const dojo = await Dojo.open(page, { query: '&battle-coin=A' });
    await page.keyboard.press('b');
    const card = page.locator('.dojo-battle-modal');
    await expect(card).toBeVisible();
    await expect(page.locator('.dojo-battle-title')).toHaveText('Battle');
    await page.locator('.dojo-battle-input').nth(0).fill('Nico');
    await page.locator('.dojo-battle-input').nth(1).fill('Dad');
    await page.keyboard.press('Enter');

    // Nico opens: he picks his own first track for deck A, then plays it.
    await expect(page.locator('.dojo-battle-card[data-kind="pick"]')).toBeVisible();
    await expect(page.locator('.dojo-battle-title')).toHaveText('Nico: pick your first track');
    await page.keyboard.press('Enter');
    await expect(card).toBeHidden();
    const first = (await battle(page)).pick.title as string;
    await expect(page.locator('.dojo-deck[data-deck="A"] .dojo-deck-track')).toHaveText(first, { ignoreCase: true, timeout: 20_000 });
    await expect(page.locator('.dojo-battle-score')).toBeVisible();
    await expect(page.locator('.dojo-battle-yays').first()).toHaveText('0 yays');
    await page.waitForFunction(() => (window as any).__dojo.snap.decks.A.bpm, null, { timeout: 30_000 });
    await dojo.play('A');

    // Dad's turn: pass the keyboard, then he picks his own track for deck B and mixes it in.
    await expect(page.locator('.dojo-battle-card[data-kind="handover"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.dojo-battle-title')).toHaveText("Dad's turn");
    await page.keyboard.press('Enter');
    await expect(page.locator('.dojo-battle-title')).toHaveText('Dad: pick your next track');
    await page.keyboard.press('Enter');
    await expect(card).toBeHidden();
    const v0 = await battle(page);
    expect(v0).toMatchObject({ phase: 'mix', mixer: 'B' });
    await expect(page.locator('.dojo-deck[data-deck="B"] .dojo-deck-track')).toHaveText(v0.pick.title, { ignoreCase: true, timeout: 20_000 });
    await expect(page.locator('.dojo-battle-turn')).toContainText('Dad: mix it in');

    // Slammed in unmatched with both basses up: a Nasty, and the crowd boos.
    await page.waitForFunction(() => (window as any).__dojo.snap.decks.B.bpm, null, { timeout: 30_000 });
    await dojo.play('B');
    await page.waitForFunction(() => (window as any).__dojo.battle.players.B.boos === 2, null, { timeout: 20_000 });
    const v = await battle(page);
    expect(v).toMatchObject({ phase: 'mix', players: { B: { lives: 3 } } });
    await expect(page.locator('.dojo-battle-turn')).toContainText('The crowd boos: 2 of 5.');
    await expect(page.locator('.dojo-battle-boo[data-on]')).toHaveCount(2);

    // B again ends it: free play is back.
    await page.keyboard.press('b');
    await expect(page.locator('.dojo-battle-score')).toBeHidden();
    await expect(page.locator('.dojo-tricks-score')).toBeVisible();
  });
});
