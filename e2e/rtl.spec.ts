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
    // Sidebar and inspector swap sides.
    const side = await page.locator('.mb-sidebar').boundingBox();
    const insp = await page.locator('.mb-inspector').boundingBox();
    expect(side!.x).toBeGreaterThan(insp!.x);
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

  test('English stays left to right', async ({ page }) => {
    await openEditor(page);
    const side = await page.locator('.mb-sidebar').boundingBox();
    const insp = await page.locator('.mb-inspector').boundingBox();
    expect(side!.x).toBeLessThan(insp!.x);
  });
});

test.describe('phone @phone-only', () => {
  test('no sideways scrolling, and the panels open as sheets', async ({ page }) => {
    await openEditor(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.locator('.mb-drawer-toggle').first().click();
    await expect(page.locator('.mb-drawer.is-open')).toBeVisible();
  });
});
