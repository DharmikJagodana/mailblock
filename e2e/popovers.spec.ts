import { expect, test, type Locator, type Page } from '@playwright/test';
import { openEditor, selectBody } from './helpers';

/** True when the element's whole box is in the window and nothing covers its corners. */
async function fullyShown(page: Page, el: Locator) {
  return el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    if (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return `outside the window: ${JSON.stringify(r)} ${(node as HTMLElement).style.cssText} vh=${innerHeight} cls=${node.className} open=${node.matches(":popover-open")}`;
    for (const [x, y] of [[r.left + 4, r.top + 4], [r.right - 4, r.top + 4], [r.left + 4, r.bottom - 4], [r.right - 4, r.bottom - 4]]) {
      const hit = document.elementFromPoint(x, y);
      if (!hit || !node.contains(hit)) return `covered at ${x},${y} by ${hit?.className}`;
    }
    return 'ok';
  });
}

test.describe('popovers and dialogs are drawn above everything', () => {
  test.use({ viewport: { width: 1100, height: 520 } });

  test('the merge-tag menu in the subject dialog is not cut off by the dialog', async ({ page }) => {
    await openEditor(page);
    await selectBody(page);
    await page.locator('.mb-inspector [data-mb-field="Subject"]').getByRole('button', { name: 'Open large editor' }).click();
    const dialog = page.getByRole('dialog', { name: 'Subject and preheader' });
    await expect(dialog).toBeVisible();
    const subject = dialog.locator('[data-mb-field="Subject"] [contenteditable=true]');
    await subject.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' {{');
    const menu = page.locator('.mb-tags-menu');
    await expect(menu).toBeVisible();
    // It settles within a frame of opening (it follows its anchor and its own size).
    await expect.poll(() => fullyShown(page, menu)).toBe('ok');
    expect(await page.locator('.mb-modal').evaluate((m) => m.matches(':popover-open'))).toBe(true);
    // Picking still works from the top layer.
    await menu.locator('.mb-tagpick-item').first().click();
    await expect(menu).toBeHidden();
    // The tag goes in as a chip after the one already there.
    await expect(subject).toContainText(/Name\W+Name/);
  });

  test('toolbar menus stay inside the window', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('button', { name: 'More', exact: true }).click();
    const pop = page.locator('.mb-menu-pop');
    await expect(pop).toBeVisible();
    await expect.poll(() => fullyShown(page, pop)).toBe('ok');
  });
});
