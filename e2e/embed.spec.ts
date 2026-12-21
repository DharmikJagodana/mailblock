import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    mb: import('../src/types/embed').MountedEditor;
    __saves: unknown[];
    __dirty: boolean[];
  }
}

test.describe('mount() for pages without React', () => {
  test('mounts, takes edits, saves, updates and destroys', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/embed.html');
    await expect(page.locator('.mb-canvas')).toBeVisible();
    // The ref's methods are on the returned object as soon as mount() returns.
    expect(await page.evaluate(() => typeof window.mb.getDesign === 'function' && Array.isArray(window.mb.getDesign().rows))).toBe(true);

    await page.evaluate(() => {
      const d = window.mb.getDesign();
      window.mb.restore({ ...d, meta: { ...d.meta, subject: 'From plain JS' } });
    });
    await expect.poll(() => page.evaluate(() => window.__dirty.at(-1))).toBe(true);
    await page.evaluate(() => window.mb.save());
    await expect.poll(() => page.evaluate(() => window.__saves.length)).toBe(1);
    expect(await page.evaluate(() => (window.__saves[0] as { meta: { subject: string } }).meta.subject)).toBe('From plain JS');

    // update() changes some options and keeps the rest (onSave still works).
    await page.evaluate(() => window.mb.update({ readOnly: true }));
    await expect(page.getByRole('button', { name: 'Add content' })).toHaveCount(0);
    await page.evaluate(() => window.mb.update({ readOnly: false }));
    await expect(page.getByRole('button', { name: 'Add content' })).toBeVisible();

    // The renderer loads on first use.
    const html = await page.evaluate(() => window.mb.exportHtml().then((r) => r.html));
    expect(html).toContain('<html');

    await page.evaluate(() => window.mb.destroy());
    await expect(page.locator('.mb-canvas')).toHaveCount(0);
    expect(await page.evaluate(() => { try { window.mb.getDesign(); return ''; } catch (e) { return (e as Error).message; } })).toContain('destroyed');
    expect(errors).toEqual([]);
  });

  test('says which selector found nothing', async ({ page }) => {
    await page.goto('/embed.html');
    const message = await page.evaluate(() => { try { (window as unknown as { mount: (t: string) => void }).mount('#nope'); return ''; } catch (e) { return (e as Error).message; } });
    expect(message).toContain('#nope');
  });
});
