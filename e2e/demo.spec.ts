import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * The live demo app: templates kept in a SQLite database in the browser,
 * saved versions, and one page per feature.
 */
const DEMO = 'http://localhost:5198/';

async function fresh(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(DEMO);
  await page.evaluate(() => new Promise((r) => {
    const q = indexedDB.deleteDatabase('mailblocks-demo');
    q.onsuccess = q.onerror = q.onblocked = r;
  }));
  await page.reload();
  await expect(page.locator('.d-card').first()).toBeVisible({ timeout: 30_000 });
  return errors;
}

test.describe('demo app', () => {
  test('opens the stress-test email with every block, and a new copy from the starter', async ({ page }) => {
    const errors = await fresh(page);
    await page.locator('.d-card', { hasText: 'Stress test: every block' }).click();
    await expect(page).toHaveURL(/#\/templates\/stress-test$/);
    await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(21, { timeout: 30_000 });
    await page.goto(DEMO);
    await page.getByRole('button', { name: '+ New template' }).click();
    await page.locator('.d-starter', { hasText: 'Stress test: every block' }).click();
    await page.getByRole('button', { name: 'Create and open' }).click();
    await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(21, { timeout: 30_000 });
    expect(errors).toEqual([]);
  });

  test('makes a template, saves a version and keeps both after a reload', async ({ page }) => {
    const errors = await fresh(page);
    const before = await page.locator('.d-card').count();
    await page.getByRole('button', { name: '+ New template' }).click();
    await page.getByRole('dialog').getByLabel('Name').fill('Spring launch');
    await page.locator('.d-starter', { hasText: 'Newsletter' }).click();
    await page.getByRole('button', { name: 'Create and open' }).click();
    await expect(page).toHaveURL(/#\/templates\/spring-launch$/);
    await expect(page.locator('.mb-canvas .mb-row').first()).toBeVisible();

    await page.locator('.d-bar').getByRole('button', { name: /^Save/ }).click();
    await page.getByRole('dialog').getByLabel(/What changed/).fill('First pass');
    await page.getByRole('dialog').getByRole('button', { name: 'Save version' }).click();
    await expect(page.locator('.d-bar-title')).toContainText('Saved as v2');

    await page.reload();
    await expect(page.locator('.d-bar-title')).toContainText('Spring launch');
    await page.goto(DEMO);
    await expect(page.locator('.d-card')).toHaveCount(before + 1);
    await expect(page.locator('.d-card', { hasText: 'Spring launch' })).toContainText('v2');
    expect(errors).toEqual([]);
  });

  test('duplicates, renames and deletes', async ({ page }) => {
    await fresh(page);
    const before = await page.locator('.d-card').count();
    await page.locator('.d-card', { hasText: 'Announcement' }).getByRole('button', { name: 'Duplicate' }).click();
    await expect(page.locator('.d-card')).toHaveCount(before + 1);
    const copy = page.locator('.d-card', { hasText: 'Announcement (copy)' });
    await copy.getByRole('button', { name: 'Rename' }).click();
    await page.getByRole('dialog').getByLabel('Name').fill('Launch note');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    const renamed = page.locator('.d-card', { hasText: 'Launch note' });
    await expect(renamed).toBeVisible();
    await renamed.getByRole('button', { name: 'Delete Launch note' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete template' }).click();
    await expect(page.locator('.d-card')).toHaveCount(before);
  });

  test('every feature demo opens without errors', async ({ page }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${DEMO}#/features`);
    const cards = page.locator('.d-feature');
    await expect(cards.first()).toBeVisible({ timeout: 30_000 });
    const links = await cards.evaluateAll((els) => els.map((e) => [e.getAttribute('href')!, e.querySelector('strong')!.textContent!]));
    expect(links.length).toBeGreaterThanOrEqual(12);
    for (const [href, title] of links) {
      await page.goto(`${DEMO}${href}`);
      await expect(page.locator('.mb-canvas .mb-row').first(), href).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('.d-bar-title')).toContainText(title);
    }
    expect(errors).toEqual([]);
  });

  test('its own pages meet WCAG 2.2 AA', async ({ page }) => {
    await fresh(page);
    const scan = async (where: string) => {
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('iframe').analyze();
      expect(r.violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    };
    await scan('templates');
    await page.getByRole('button', { name: '+ New template' }).click();
    await scan('new template dialog');
    await page.keyboard.press('Escape');
    await page.goto(`${DEMO}#/features`);
    await expect(page.locator('.d-feature').first()).toBeVisible();
    await scan('feature demos');
  });
});
