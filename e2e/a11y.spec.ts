import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openEditor, openSection, selectBody } from './helpers';

const scan = async (page: Page) => {
  const r = await new AxeBuilder({ page })
    .include('.mb-editor')
    .exclude('.mb-email-frame')
    .exclude('.mb-canvas .mb-block-content')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
};

for (const theme of ['light', 'dark'] as const) {
  test.describe(`accessibility (${theme}) @phone`, () => {
    test('editor states meet WCAG 2.2 AA', async ({ page }) => {
      await openEditor(page, { 'mb-look': theme });
      await expect(page.locator('.mb-editor')).toHaveAttribute('data-mb-theme', theme);
      await page.waitForTimeout(400); // theme transition
      expect(await scan(page), 'start').toEqual([]);
      if ((page.viewportSize()?.width ?? 0) > 900) {
        await page.locator('.mb-canvas .mb-block').nth(1).click();
        expect(await scan(page), 'block selected').toEqual([]);
        await selectBody(page);
        await openSection(page, 'Dates and numbers');
        expect(await scan(page), 'email settings').toEqual([]);
      }
    });
  });
}

test('right to left editor meets WCAG 2.2 AA', async ({ page }) => {
  await openEditor(page, { 'mb-ui-locale': 'ar' });
  expect(await scan(page)).toEqual([]);
});
