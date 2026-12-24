import { expect, test } from '@playwright/test';
import { openEditor } from './helpers';

test.describe('editor language and direction', () => {
  test('Arabic mirrors the interface but keeps the email as written', async ({ page }) => {
    const errors = await openEditor(page, { 'mb-ui-locale': 'ar' });
    const editor = page.locator('.mb-editor');
    await expect(editor).toHaveAttribute('dir', 'rtl');
    await expect(editor).toHaveAttribute('lang', 'ar');
    // The email keeps its own direction.
    await expect(page.locator('.mb-email')).toHaveAttribute('dir', 'ltr');
    // The panel moves to the left.
    const dock = await page.locator('.mb-dock').boundingBox();
    const canvas = await page.locator('.mb-canvas').boundingBox();
    expect(dock!.x).toBeLessThan(canvas!.x);
    expect(errors).toEqual([]);
  });

  for (const [lang, undo] of [['de', 'Rückgängig'], ['fr', 'Annuler'], ['es', 'Deshacer']] as const) {
    test(`${lang} loads its built-in translation and stays left to right`, async ({ page }) => {
      const errors = await openEditor(page, { 'mb-ui-locale': lang });
      const editor = page.locator('.mb-editor');
      await expect(editor).toHaveAttribute('dir', 'ltr');
      await expect(editor).toHaveAttribute('lang', lang);
      await expect(page.getByRole('button', { name: new RegExp(`^${undo}`) })).toBeVisible();
      expect(errors).toEqual([]);
    });
  }

  for (const [browser, lang, dir, undo] of [['ar-AE', 'ar-AE', 'rtl', 'تراجع'], ['he-IL', 'he-IL', 'rtl', 'ביטול'], ['de-AT', 'de-AT', 'ltr', 'Rückgängig'], ['ja-JP', 'en', 'ltr', 'Undo']] as const) {
    test(`opens in the browser's language: ${browser}`, async ({ browser: b }) => {
      const context = await b.newContext({ locale: browser });
      const page = await context.newPage();
      await openEditor(page);
      const editor = page.locator('.mb-editor');
      await expect(editor).toHaveAttribute('lang', lang);
      await expect(editor).toHaveAttribute('dir', dir);
      await expect(page.getByRole('button', { name: new RegExp(`^${undo}`) })).toBeVisible();
      await context.close();
    });
  }

  test('the panel mirrors exactly when the interface turns right to left', async ({ page }) => {
    await openEditor(page);
    // Same words, both directions: every control must land on the mirrored spot.
    const places = () =>
      page.evaluate(() => {
        const box = document.querySelector('.mb-editor')!.getBoundingClientRect();
        const rtl = document.querySelector('.mb-editor')!.getAttribute('dir') === 'rtl';
        return [...document.querySelectorAll<HTMLElement>('.mb-topbar button, .mb-dock button, .mb-dock .mb-label')]
          .filter((el) => el.checkVisibility({ visibilityProperty: true }))
          .map((el) => {
            const r = el.getBoundingClientRect();
            return `${el.getAttribute('aria-label') ?? el.textContent}: ${Math.round((rtl ? box.right - r.right : r.left - box.left) / 3)}`;
          });
      });
    const turn = (dir: string) => page.locator('.mb-editor').evaluate((el, d) => el.setAttribute('dir', d), dir);
    for (const tab of ['Content', 'Rows', 'Body']) {
      await page.getByRole('tab', { name: tab }).click();
      await turn('ltr');
      const before = await places();
      await turn('rtl');
      expect(await places(), tab).toEqual(before);
      await turn('ltr');
    }
  });

  test('an Arabic interface translates and turns the history panel too, and keeps letters joined', async ({ page }) => {
    await openEditor(page, { 'mb-ui-locale': 'ar' });
    await expect(page.locator('.mb-palette-title').first()).toHaveCSS('letter-spacing', /^(normal|0px)$/);
    await page.getByRole('button', { name: 'History' }).click();
    const history = page.locator('.mb-history');
    await expect(history).toHaveAttribute('dir', 'rtl');
    await expect(history).toHaveAttribute('lang', 'ar');
  });

  test('English stays left to right', async ({ page }) => {
    await openEditor(page);
    const dock = await page.locator('.mb-dock').boundingBox();
    const canvas = await page.locator('.mb-canvas').boundingBox();
    expect(dock!.x).toBeGreaterThan(canvas!.x);
  });
});

test.describe('phone @phone-only', () => {
  test('starts with the sheet closed, and opens it below the email', async ({ page }) => {
    await openEditor(page);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    const dock = page.locator('.mb-dock');
    await expect(dock).toHaveClass(/is-collapsed/);
    const emailWidth = async () => Math.round((await page.locator('.mb-email').boundingBox())!.width);
    const room = await page.locator('.mb-canvas').evaluate((el) => el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) * 2);
    await expect.poll(emailWidth).toBe(Math.floor(room));
    await page.getByRole('tab', { name: 'Content' }).tap();
    await expect(page.locator('.mb-palette-item').first()).toBeVisible();
    // The email keeps its width, and stays in view above the sheet.
    expect(await emailWidth()).toBe(Math.floor(room));
    expect((await page.locator('.mb-canvas').boundingBox())!.height).toBeGreaterThan(150);
    expect(await overflow()).toBeLessThanOrEqual(0);
    // Adding a block closes the sheet, so the new block shows.
    await page.locator('.mb-palette-item', { hasText: 'Divider' }).tap();
    await expect(dock).toHaveClass(/is-collapsed/);
    await expect(page.locator('.mb-canvas .mb-block.is-selected')).toBeVisible();
  });

  test('a selected block gets a strip of its settings, one tap each', async ({ page }) => {
    await openEditor(page);
    const block = page.locator('.mb-canvas .mb-block', { hasText: 'Your quote is ready' }).first();
    await block.tap({ position: { x: 20, y: 12 } });
    const dock = page.locator('.mb-dock');
    await expect(dock).toHaveClass(/is-collapsed/);
    await page.getByRole('tab', { name: 'Heading' }).tap();
    await expect(page.locator('.mb-inspector [data-mb-field="Level"]')).toBeVisible();
    await expect(block).toBeInViewport();
    // Another setting takes its place; a second tap closes the sheet.
    await page.getByRole('tab', { name: 'Spacing' }).tap();
    await expect(page.locator('.mb-inspector [data-mb-field="Level"]')).toBeHidden();
    await expect(page.locator('[data-mb-section="Spacing"]')).toBeVisible();
    await page.getByRole('tab', { name: 'Spacing' }).tap();
    await expect(dock).toHaveClass(/is-collapsed/);
    await page.getByRole('button', { name: 'Close' }).tap();
    await expect(page.getByRole('tab')).toHaveText(['Content', 'Rows', 'Layers', 'Body']);
  });

  test('the plus on the strip adds a block below the selected one', async ({ page }) => {
    await openEditor(page);
    const blocks = page.locator('.mb-canvas .mb-block');
    const heading = blocks.filter({ hasText: 'Your quote is ready' }).first();
    const at = await blocks.evaluateAll((all) => all.findIndex((b) => b.textContent?.includes('Your quote is ready')));
    await heading.tap({ position: { x: 20, y: 12 } });
    await page.getByRole('button', { name: 'Add a block below' }).tap();
    await page.locator('.mb-palette-item', { hasText: 'Divider' }).tap();
    await expect(blocks.nth(at + 1)).toHaveClass(/is-selected/);
    await expect(blocks.nth(at + 1)).toHaveAttribute('aria-label', /Divider/);
  });
});
