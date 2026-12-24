import { expect, test, type Page } from '@playwright/test';
import { openEditor } from './helpers';

/** Text in the interface (not the email's own) that doesn't use the design tokens: its font, size or weight. */
const strays = (page: Page) =>
  page.evaluate(() => {
    const root = getComputedStyle(document.querySelector('.mb-editor')!);
    const token = (name: string) => root.getPropertyValue(`--mb-font-${name}`).trim();
    const sizes = ['xs', 'sm', 'md', 'base', 'lg', 'xl'].map((s) => token(`size-${s}`));
    const weights = ['regular', 'medium', 'semibold', 'bold'].map((w) => token(`weight-${w}`));
    const first = (family: string) => family.split(',')[0].replace(/["']/g, '').trim();
    const families = [first(token('family')), first(token('mono'))];
    const found = new Set<string>();
    for (const el of document.querySelectorAll<HTMLElement>('.mb-editor *, .mb-modal *, .mb-history *')) {
      // The email, icons drawn as text, samples of other fonts, and the inbox preview show something else on purpose.
      if (el.closest('.mb-email, .mb-format-slot, .mb-palette-icon, .mb-list-main, .mb-inbox-row, .mb-starter-icon, svg')) continue;
      const isField = el.matches('select, textarea, input:not([type=color], [type=checkbox], [type=radio], [type=range], [type=file])');
      const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
      if ((!isField && !hasText) || !el.checkVisibility({ visibilityProperty: true })) continue;
      const css = getComputedStyle(el);
      const wrong = [!families.includes(first(css.fontFamily)) && css.fontFamily, !sizes.includes(css.fontSize) && css.fontSize, !weights.includes(css.fontWeight) && css.fontWeight].filter(Boolean);
      if (wrong.length) found.add(`${el.tagName.toLowerCase()}.${el.className} "${(el.textContent ?? '').trim().slice(0, 20)}": ${wrong.join(', ')}`);
    }
    return [...found];
  });

test('the interface uses one font, and only the sizes and weights of the design tokens', async ({ page }) => {
  await openEditor(page);
  for (const tab of ['Content', 'Rows', 'Layers', 'Body']) {
    await page.getByRole('tab', { name: tab }).click();
    expect(await strays(page), tab).toEqual([]);
  }
  await page.locator('.mb-canvas .mb-block', { hasText: 'Your quote is ready' }).first().click({ position: { x: 20, y: 12 } });
  expect(await strays(page), 'block settings').toEqual([]);
  for (const name of ['Data this email needs', /^Check/]) {
    await page.locator('.mb-tools').getByRole('button', { name }).click();
    await page.waitForTimeout(300);
    expect(await strays(page), String(name)).toEqual([]);
  }
  await page.locator('.mb-lang-menu .mb-menu-btn').click();
  await page.locator('.mb-menu-item').last().click();
  expect(await strays(page), 'languages').toEqual([]);
  // Parts an app shows next to the editor look the same.
  await page.locator('.pg-bar').getByRole('button', { name: 'History' }).click();
  await expect(page.locator('.mb-history .mb-version').first()).toBeVisible();
  expect(await strays(page), 'history').toEqual([]);
  await page.locator('.pg-bar').getByRole('button', { name: 'Preview' }).click();
  await expect(page.locator('.mb-modal')).toBeVisible();
  expect(await strays(page), 'preview').toEqual([]);
});
