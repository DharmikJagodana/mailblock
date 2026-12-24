import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const DEMO = 'http://localhost:5198/';
test.use({ actionTimeout: 8000 });
test.setTimeout(60_000);

async function fresh(page: Page) {
  await page.goto(DEMO);
  await page.evaluate(() => new Promise((r) => {
    const q = indexedDB.deleteDatabase('mailblocks-demo');
    q.onsuccess = q.onerror = q.onblocked = r;
  }));
  await page.reload();
  await expect(page.locator('.d-card').first()).toBeVisible({ timeout: 30_000 });
}
const card = (page: Page, name: string) => page.locator('.d-card', { hasText: name });
const file = (page: Page, i: number) => page.locator('.d-toolbar input[type=file]').nth(i);
const menu = async (page: Page, name: string) => {
  const btn = page.locator('.d-more-menu').getByRole('button', { name });
  if (!(await btn.isVisible())) await page.locator('.d-more summary').click();
  return btn;
};

test.describe('demo pages', () => {
  test('search, export, import, and a wrong file', async ({ page }) => {
    await fresh(page);
    const n = await page.locator('.d-card').count();
    const q = page.getByRole('searchbox', { name: 'Search templates' });
    await q.fill('newsl');
    await expect(page.locator('.d-card')).toHaveCount(1);
    await q.fill('zzz');
    await expect(page.locator('.d-empty')).toContainText('No templates match “zzz”.');
    await q.fill('');
    await expect(page.locator('.d-card')).toHaveCount(n);
    const [dl] = await Promise.all([page.waitForEvent('download'), card(page, 'Newsletter').getByRole('button', { name: 'Export' }).click()]);
    const json = JSON.parse(readFileSync((await dl.path())!, 'utf8'));
    expect(json.design.rows.length).toBeGreaterThan(0);
    await file(page, 0).setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
    await expect(page.locator('body')).toContainText('isn’t a mailblocks design');
    await file(page, 0).setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...json, name: 'Came back' })) });
    await expect(page).toHaveURL(/#\/templates\/came-back$/);
    await expect(page.locator('.mb-canvas')).toContainText('This month', { timeout: 30_000 });
  });

  test('database: download, start over, load it back, and a wrong file', async ({ page }) => {
    await fresh(page);
    const n = await page.locator('.d-card').count();
    await card(page, 'Newsletter').getByRole('button', { name: 'Duplicate' }).click();
    await expect(page.locator('.d-card')).toHaveCount(n + 1);
    const [dl] = await Promise.all([page.waitForEvent('download'), (await menu(page, 'Download as .sqlite')).click()]);
    const db = readFileSync((await dl.path())!);
    expect(db.subarray(0, 15).toString()).toBe('SQLite format 3');
    await (await menu(page, 'Start over…')).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('.d-card')).toHaveCount(n + 1);
    await (await menu(page, 'Start over…')).click();
    await page.getByRole('dialog').getByRole('button', { name: /Delete everything/ }).click();
    await expect(page.locator('.d-card')).toHaveCount(n);
    await file(page, 1).setInputFiles({ name: 'x.sqlite', mimeType: 'application/vnd.sqlite3', buffer: Buffer.from('not a database') });
    await expect(page.locator('body')).toContainText('isn’t a SQLite database');
    await file(page, 1).setInputFiles({ name: 'x.sqlite', mimeType: 'application/vnd.sqlite3', buffer: db });
    await expect(page.locator('.d-card')).toHaveCount(n + 1);
    // Still working and still there after a reload.
    await page.reload();
    await expect(page.locator('.d-card')).toHaveCount(n + 1, { timeout: 30_000 });
  });

  test('a template: draft, history, restore, preview, download', async ({ page }) => {
    await fresh(page);
    await card(page, 'Quote with live data').locator('h3 a').click();
    await expect(page.locator('.mb-canvas .mb-row').first()).toBeVisible({ timeout: 30_000 });
    await page.locator('.d-bar').getByRole('button', { name: 'History' }).click();
    await page.locator('.mb-history .mb-version', { hasText: 'v1' }).click();
    await page.locator('.mb-history').getByRole('button', { name: 'Restore v1' }).click();
    await expect(page.locator('.d-bar-title span')).toContainText(/Restored v1|Draft saved/);
    await page.locator('.d-bar').getByRole('button', { name: 'Preview' }).click();
    const d = page.getByRole('dialog', { name: 'Preview' });
    await expect(d.locator('iframe')).toBeVisible({ timeout: 20_000 });
    await d.getByRole('button', { name: 'Close' }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download HTML' }).click()]);
    expect(readFileSync((await dl.path())!, 'utf8')).toMatch(/<!doctype html>/i);
    await page.getByRole('link', { name: 'Back to templates' }).click();
    await expect(card(page, 'Quote with live data').locator('.d-badge')).toHaveText('Draft');
  });

  test('a feature demo: notes, preview, download, save as a template, next', async ({ page }) => {
    await fresh(page);
    await page.locator('.d-nav a', { hasText: 'Feature demos' }).click();
    await page.locator('a[href^="#/features/"]').first().click();
    await expect(page.locator('.mb-canvas .mb-row').first()).toBeVisible({ timeout: 30_000 });
    const url = page.url();
    const notes = page.getByRole('button', { name: 'What to try' });
    const was = await notes.getAttribute('aria-expanded');
    await notes.click();
    await expect(notes).toHaveAttribute('aria-expanded', was === 'true' ? 'false' : 'true');
    if (was === 'true') await notes.click();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download HTML' }).click()]);
    expect(dl.suggestedFilename()).toMatch(/\.html$/);
    await page.locator('.d-notes').getByRole('link', { name: /^Next:/ }).click();
    await expect.poll(() => page.url()).not.toBe(url);
    await expect(page.locator('.mb-canvas .mb-row').first()).toBeVisible({ timeout: 30_000 });
    await page.locator('.d-bar').getByRole('button', { name: /^Save/ }).click();
    await expect(page).toHaveURL(/#\/templates\//);
  });

  test('an uploaded image shows on the canvas', async ({ page }) => {
    await fresh(page);
    await page.getByRole('button', { name: '+ New template' }).click();
    await page.locator('.d-starter', { hasText: 'Blank' }).click();
    await page.getByRole('button', { name: 'Create and open' }).click();
    await expect(page.locator('.mb-canvas')).toBeVisible({ timeout: 30_000 });
    await page.locator('.mb-palette-item', { hasText: /Image$/ }).click();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const input = page.locator('.mb-inspector [data-mb-field="Image URL"] input');
    await input.nth(1).setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png });
    await page.getByRole('dialog', { name: 'Crop image' }).getByRole('button', { name: 'Use original' }).click();
    await expect(input.first()).toHaveValue(/^data:image/);
    await expect(page.locator('.mb-canvas .mb-block img')).toBeVisible({ timeout: 2000 });
  });
});
