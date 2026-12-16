import { expect, test } from '@playwright/test';
import { blockCount, openEditor, openSection, selectBody } from './helpers';

test.describe('editing', () => {
  test('loads the demo email without errors', async ({ page }) => {
    const errors = await openEditor(page);
    await expect(page.locator('.mb-editor')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('.mb-canvas')).toContainText('Your quote is ready');
    expect(errors).toEqual([]);
  });

  test('adds a block from the palette, then undo and redo', async ({ page }) => {
    await openEditor(page);
    const before = await blockCount(page);
    await page.locator('.mb-palette-item', { hasText: 'Divider' }).click();
    await expect.poll(() => blockCount(page)).toBe(before + 1);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(() => blockCount(page)).toBe(before);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect.poll(() => blockCount(page)).toBe(before + 1);
  });

  test('selecting a block shows its settings', async ({ page }) => {
    await openEditor(page);
    await page.locator('.mb-canvas .mb-block', { hasText: 'Your quote is ready' }).first().click();
    await expect(page.locator('.mb-inspector')).toContainText('Level');
    await page.keyboard.press('Escape');
  });

  test('merge tag picker inserts a chip, and the chip takes a date format', async ({ page }) => {
    await openEditor(page);
    await selectBody(page);
    const subject = page.locator('.mb-inspector [data-mb-field="Subject"]');
    await subject.locator('.mb-tagfield-btn').click();
    await page.keyboard.type('close');
    await page.keyboard.press('Enter');
    const panel = page.locator('.mb-tagformat');
    await expect(panel).toBeVisible();
    await panel.locator('[data-mb-field="Date format"] select').selectOption('long');
    await panel.getByRole('button', { name: 'Apply' }).click();
    await expect(subject.locator('.mb-tagchip.has-format')).toHaveText(/Close date · Long/);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('mb-subject'))).toContain('{{item.close_date | date: "long"}}');
    // Clicking the chip opens its format again with the saved value.
    await subject.locator('.mb-tagchip.has-format').click();
    await expect(panel.locator('[data-mb-field="Date format"] select')).toHaveValue('long');
  });

  test('the email locale changes how dates show on the canvas', async ({ page }) => {
    await openEditor(page);
    await selectBody(page);
    await openSection(page, 'Dates and numbers');
    await page.locator('.mb-inspector [data-mb-field="Locale"] input').fill('de-DE');
    await page.keyboard.press('Enter');
    await page.locator('.mb-inspector [data-mb-field="Date format"] select').first().selectOption('long');
    await expect(page.locator('.mb-canvas')).toContainText('31. Dezember 2026');
    await expect(page.locator('.mb-format-preview')).toContainText('Dezember');
  });

  test('check panel lists problems', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('button', { name: /^Check/ }).click();
    await expect(page.locator('.mb-issues').first()).toBeVisible();
  });

  test('preview renders the email', async ({ page }) => {
    await openEditor(page);
    await page.locator('.pg-bar').getByRole('button', { name: 'Preview' }).click();
    const frame = page.frameLocator('iframe').first();
    await expect(frame.locator('body')).toContainText('Your quote is ready', { timeout: 15_000 });
  });

  test('preview switches between language versions', async ({ page }) => {
    await openEditor(page);
    await page.locator('.pg-bar').getByRole('button', { name: 'Preview' }).click();
    const frame = page.frameLocator('iframe').first();
    await expect(frame.locator('body')).toContainText('Your quote is ready', { timeout: 15_000 });
    await page.getByRole('combobox', { name: 'Language version' }).selectOption('de');
    await expect(frame.locator('body')).toContainText('Ihr Angebot ist fertig', { timeout: 15_000 });
    await expect(frame.locator('html')).toHaveAttribute('lang', 'de');
  });
});
