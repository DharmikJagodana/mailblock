import { expect, type Page } from '@playwright/test';

/** Open the playground with a clean slate (and optional saved settings), wait for the canvas. */
export async function openEditor(page: Page, settings: Record<string, string> = {}, query = '') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/${query}`);
  // Let the first load finish its own storage writes before replacing them.
  await expect(page.locator('.mb-canvas .mb-row').first()).toBeVisible();
  await page.evaluate((s) => {
    localStorage.clear();
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, settings);
  await page.goto(`/${query}`);
  await expect(page.locator('.mb-canvas .mb-row').first()).toBeVisible();
  // Linked components load after the first paint; wait for them so block counts are final.
  await expect(page.locator('.mb-canvas .mb-placeholder', { hasText: 'Loading' })).toHaveCount(0);
  return errors;
}

/** Deselect by clicking the canvas margin, then open the email's own settings on the Body tab. */
export async function selectBody(page: Page) {
  await page.locator('.mb-canvas').click({ position: { x: 6, y: 6 } });
  await page.getByRole('tab', { name: 'Body' }).click();
  await expect(page.locator('.mb-inspector [data-mb-field="Subject"]')).toBeVisible();
}

/** Open an inspector section by its title if it is closed. */
export async function openSection(page: Page, title: string) {
  const sec = page.locator('.mb-inspector .mb-section', { hasText: title }).first();
  const head = sec.locator('.mb-section-head').first();
  if ((await head.getAttribute('aria-expanded')) === 'false') await head.click();
  return sec;
}

export const blockCount = (page: Page) => page.locator('.mb-canvas .mb-block').count();
