import { expect, test, type Page } from '@playwright/test';
import { openEditor } from './helpers';

/** What a person could not reach or read at this width: controls off the screen, cut off, or under something else. */
const problems = (page: Page) =>
  page.evaluate(() => {
    const width = window.innerWidth;
    const found: string[] = [];
    if (document.documentElement.scrollWidth > width) found.push('the page scrolls sideways');
    for (const el of document.querySelectorAll<HTMLElement>('.mb-topbar, .mb-inspector-body, .mb-palette, .mb-layers')) {
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 1) found.push(`${el.className} scrolls sideways`);
    }
    // These lines are made to scroll sideways.
    const scrollers = '.mb-strip-tabs, .mb-rt-toolbar-scroll';
    for (const el of document.querySelectorAll<HTMLElement>('.mb-topbar button, .mb-dock button, .mb-dock input, .mb-dock select, .mb-block-toolbar button')) {
      if (el.closest(scrollers) || !el.checkVisibility({ visibilityProperty: true })) continue;
      const box = el.getBoundingClientRect();
      const name = el.getAttribute('aria-label') ?? el.textContent;
      // From 721 to 960px the open panel lies over the email.
      const under = el.closest('.mb-block-toolbar') && document.querySelector('.mb-dock:not(.is-collapsed):not(.is-sheet)');
      if (!under && (box.left < -1 || box.right > width + 1)) found.push(`"${name}" is off the screen`);
      if (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 1) found.push(`"${name}" doesn't fit its button`);
      if (el.closest('.mb-topbar')) {
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        if (top && !el.contains(top) && !top.contains(el)) found.push(`"${name}" is covered`);
      }
    }
    return found;
  });

/** Every breakpoint from both sides, and steps between them. */
const WIDTHS = [1500, 1440, 1360, 1300, 1241, 1240, 1160, 1080, 1024, 961, 960, 900, 840, 768, 721, 720, 660, 601, 600, 540, 480, 430, 390, 360, 340, 320, 300];

for (const lang of ['en', 'de', 'ar']) {
  test(`everything stays in reach from 1500 down to 300px (${lang})`, async ({ page }) => {
    await openEditor(page, { 'mb-ui-locale': lang });
    const collapsed = page.locator('.mb-dock.is-collapsed');
    const check = async (state: string) => {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        await expect(page.locator('.mb-editor.is-small')).toHaveCount(width <= 720 ? 1 : 0);
        // Tabs open the panel wherever it is folded away.
        if (state !== 'selected') {
          const tab = page.locator('.mb-rail [role=tab]').nth(state === 'blocks' ? 0 : 3);
          if ((await collapsed.count()) || (await tab.getAttribute('aria-selected')) === 'false') await tab.click();
        }
        expect(await problems(page), `${state} at ${width}px`).toEqual([]);
      }
    };
    await check('blocks');
    await page.setViewportSize({ width: 1500, height: 800 });
    await check('body');
    await page.setViewportSize({ width: 1500, height: 800 });
    await page.locator('.mb-canvas .mb-block', { hasText: 'Your quote is ready' }).first().click({ position: { x: 20, y: 12 } });
    await check('selected');
  });
}
