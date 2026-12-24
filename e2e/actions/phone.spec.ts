import { expect, test, type Page } from '@playwright/test';
import { block, blocksOf, design, field, names, openEditor, openStarter } from './actions';

test.use({ actionTimeout: 6000 });

const start = async (page: Page) => {
  await openStarter(page);
  await page.locator('.mb-starter-card', { hasText: 'Announcement' }).tap();
  await expect(page.locator('.mb-canvas .mb-block')).toHaveCount(3);
  // The first block is selected; close its settings to get the tabs back.
  await page.locator('.mb-strip').getByRole('button', { name: 'Close' }).tap();
};
const bar = (page: Page, name: string) => page.locator('.mb-canvas .mb-block-toolbar').getByRole('button', { name });

test.describe('on a phone @phone-only', () => {
  test('every block, added from the sheet', async ({ page }) => {
    test.setTimeout(60_000);
    await start(page);
    for (const [i, name] of ['Heading', 'Text', 'Image', 'Button', 'Divider', 'Spacer', 'Social', 'Menu', 'Video', 'Table', 'HTML', 'Data field', 'Repeating table / list', 'Countdown', 'Promo code'].entries()) {
      if (await page.locator('.mb-strip').isVisible()) await page.locator('.mb-strip').getByRole('button', { name: 'Close' }).tap();
      await page.getByRole('tab', { name: 'Content' }).tap();
      await page.locator('.mb-palette-item', { hasText: new RegExp(`${name.replace('/', '\\/')}$`) }).first().tap();
      await expect.poll(async () => (await names(page)).length, name).toBe(4 + i);
      await expect(page.locator('.mb-dock')).toHaveClass(/is-collapsed/);
    }
  });

  test('move, duplicate, delete and undo a block', async ({ page }) => {
    await start(page);
    await block(page, 'See what').tap();
    await bar(page, 'Move up').tap();
    await expect.poll(() => names(page)).toEqual(['Heading', 'Button', 'Text']);
    await bar(page, 'Duplicate').tap();
    await expect.poll(() => names(page)).toEqual(['Heading', 'Button', 'Button', 'Text']);
    await bar(page, 'Delete').tap();
    await expect.poll(() => names(page)).toEqual(['Heading', 'Button', 'Text']);
    await page.locator('.mb-toast').getByRole('button', { name: 'Undo' }).tap();
    await expect.poll(async () => (await names(page)).length).toBe(4);
    await page.getByRole('button', { name: 'Undo', exact: true }).first().tap();
    await expect.poll(async () => (await names(page)).length).toBe(3);
  });

  test('the first tap selects, the second types; bold from the bar; Done closes the keyboard', async ({ page }) => {
    await start(page);
    const text = block(page, 'Tell readers');
    await text.tap();
    await expect(page.locator('.mb-typing-bar')).toHaveCount(0);
    await text.locator('.mb-editable').tap();
    await expect(text.locator('.mb-editable')).toBeFocused();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Hi there');
    await page.keyboard.press('ControlOrMeta+a');
    await page.locator('.mb-format-slot').getByRole('button', { name: 'Bold' }).tap();
    await expect.poll(async () => (blocksOf(await design(page))[1].props as { html: string }).html).toMatch(/<(b|strong)>Hi there/);
    await page.locator('.mb-typing-bar').getByRole('button', { name: 'Done' }).tap();
    await expect(page.locator('.mb-typing-bar')).toHaveCount(0);
  });

  test('change a setting in the sheet and see it on the email', async ({ page }) => {
    await start(page);
    await block(page, 'See what').tap();
    await page.getByRole('tab', { name: 'Button style' }).tap();
    const f = field(page.locator('.mb-inspector'), 'Radius');
    await f.getByRole('button', { name: 'Increase' }).tap();
    await expect.poll(async () => (blocksOf(await design(page))[2].props as { borderRadius: number }).borderRadius).toBe(7);
    await expect(block(page, 'See what')).toBeInViewport();
  });

  test('drag a tile onto the email with a long press', async ({ page }) => {
    await start(page);
    await page.getByRole('tab', { name: 'Content' }).tap();
    const from = (await page.locator('.mb-palette-item', { hasText: /Divider$/ }).boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const at = (x: number, y: number) => [{ x, y }];
    const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(x, y) });
    await page.waitForTimeout(350);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(x, y - 20) });
    await page.waitForTimeout(150);
    const to = (await page.locator('.mb-canvas .mb-block').nth(1).boundingBox())!;
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(x + ((to.x + 100 - x) * i) / 6, y - 20 + ((to.y + 2 - y + 20) * i) / 6) });
    await page.waitForTimeout(150);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => names(page)).toEqual(['Heading', 'Divider', 'Text', 'Button']);
  });

  test('layers, email settings and the tools in the More menu', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('tab', { name: 'Layers' }).tap();
    await page.locator('.mb-layer-name', { hasText: 'Review and sign' }).tap();
    await expect(page.locator('.mb-canvas .mb-block.is-selected')).toContainText('Review and sign');
    await page.locator('.mb-strip').getByRole('button', { name: 'Close' }).tap();
    await page.getByRole('tab', { name: 'Body' }).tap();
    await expect(field(page.locator('.mb-inspector'), 'Subject')).toBeVisible();
    for (const [name, panel] of [['Data this email needs', '.mb-data-panel'], ['Languages', '.mb-languages']]) {
      await page.getByRole('button', { name: 'More', exact: true }).tap();
      await page.getByRole('menuitem', { name }).tap();
      await expect(page.locator(panel)).toBeVisible();
      await page.locator(panel).getByRole('button', { name: 'Close', exact: true }).tap();
      await expect(page.locator(panel)).toBeHidden();
    }
    await page.locator('.mb-tools').getByRole('button', { name: /^Check/ }).tap();
    await expect(page.locator('.mb-quality')).toBeVisible();
  });

  test('desktop and mobile view', async ({ page }) => {
    await start(page);
    const w = async () => Math.round((await page.locator('.mb-email').boundingBox())!.width);
    await page.getByRole('button', { name: 'Desktop', exact: true }).tap();
    await expect.poll(w).toBe(600);
    await page.getByRole('button', { name: 'Mobile', exact: true }).tap();
    await expect.poll(w).toBeLessThan(420);
  });
});
