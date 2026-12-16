import { expect, test } from '@playwright/test';
import { renderEmail } from '../src/render/node';
import { createBlock, createDesign, createRow } from '../src/schema';
import type { Block, Row } from '../src/schema/types';

/**
 * Phone-only and desktop-only content, opened with the stylesheet (most mail
 * apps) and without it (the Gmail apps with non-Google accounts drop <style>).
 * Without a stylesheet the email can't tell a phone from a desktop, and the
 * apps that drop it are phone apps, so it shows the phone version.
 */
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const text = (s: string) => createBlock('text', { html: `<p>${s}</p>` });
const row = (s: string, hideOn: Row['hideOn'], props: Record<string, unknown> = {}): Row => {
  const r = { ...createRow([1], [[text(s)]]), hideOn };
  Object.assign(r.props, props);
  return r;
};
const design = createDesign([
  row('Always', null),
  row('Desk row', 'mobile'),
  row('Desk full', 'mobile', { fullWidth: true }),
  row('Desk band', 'mobile', { backgroundColor: '#ffeecc' }),
  row('Desk card', 'mobile', { borderRadius: 12, contentBackgroundColor: '#eeeeee' }),
  createRow([1], [[
    { ...createBlock('image', { src: 'https://img.test/a.png', alt: 'Desk image' }), hideOn: 'mobile' } as Block,
    { ...text('Desk block'), hideOn: 'mobile' } as Block,
    { ...text('Phone block'), hideOn: 'desktop' } as Block,
  ]]),
  row('Phone row', 'desktop'),
]);
const DESK = ['Desk row', 'Desk full', 'Desk band', 'Desk card', 'Desk block', 'Desk image'];
const PHONE = ['Phone block', 'Phone row'];

test.describe('phone-only and desktop-only content', () => {
  for (const [name, width, stripStyle, expected] of [
    ['desktop with styles', 800, false, 'desktop'],
    ['phone with styles', 375, false, 'phone'],
    ['phone app that drops styles', 375, true, 'phone'],
  ] as const) {
    test(`${name} shows the ${expected} version`, async ({ page }) => {
      let { html } = await renderEmail(design, {});
      // Drop every <style> element, as those apps do (repeated until none is left).
      for (let prev = ''; stripStyle && prev !== html; ) {
        prev = html;
        html = html.replace(/<style[\s\S]*?<\/style>/gi, '');
      }
      await page.route('**/*', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }));
      await page.setViewportSize({ width, height: 900 });
      await page.setContent(html, { waitUntil: 'load' });
      const shown = await page.evaluate((labels) => {
        const visible = (el: Element | undefined | null) => {
          if (!el || !el.getClientRects().length) return false;
          const r = el.getBoundingClientRect();
          for (let a: Element | null = el; a; a = a.parentElement) {
            if (getComputedStyle(a).overflow === 'visible') continue;
            const ar = a.getBoundingClientRect();
            if (ar.height < 1 || ar.bottom <= r.top) return false;
          }
          return true;
        };
        const find = (l: string) => [...document.querySelectorAll('p')].find((p) => p.textContent === l) ?? document.querySelector(`img[alt="${l}"]`);
        return labels.filter((l) => visible(find(l)));
      }, ['Always', ...DESK, ...PHONE]);
      expect(shown).toEqual(['Always', ...(expected === 'desktop' ? DESK : PHONE)]);
    });
  }
});
