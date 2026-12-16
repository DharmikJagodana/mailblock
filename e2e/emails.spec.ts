import { expect, test } from '@playwright/test';
import { renderEmail } from '../src/render/node';
import { SAMPLE_LANGUAGES, samples } from '../test/fixtures/samples';

/**
 * Every sample, in every language, opened at phone and desktop widths the
 * way a mail app's web view shows it: nothing scrolls sideways, text stays
 * readable, and right-to-left text reads and aligns right to left.
 */
const WIDTHS = [320, 375, 414, 800];
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test.describe('rendered emails', () => {
  for (const s of samples()) {
    for (const lang of s.languages ?? SAMPLE_LANGUAGES) {
      test(`${s.name} in ${lang} fits phones and desktops`, async ({ page }) => {
        const { html } = await renderEmail(s.design, { data: s.data, customBlocks: s.customBlocks, language: lang === 'en' ? null : lang, now: new Date('2026-12-15T12:00:00Z') });
        // No network: images are a 1×1 picture.
        await page.route('**/*', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }));
        for (const width of WIDTHS) {
          for (const colorScheme of width === 375 ? (['light', 'dark'] as const) : (['light'] as const)) {
            await page.setViewportSize({ width, height: 800 });
            await page.emulateMedia({ colorScheme });
            await page.setContent(html, { waitUntil: 'load' });
            const problems = await page.evaluate(() => {
              const out: string[] = [];
              const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
              const backgroundOf = (el: Element | null): string => {
                for (let e = el; e; e = e.parentElement) {
                  const c = getComputedStyle(e).backgroundColor;
                  const v = rgb(c);
                  if (v.length && (v.length < 4 || v[3] > 0.5)) return c;
                }
                return 'rgb(255,255,255)';
              };
              const lum = (c: string) => {
                const [r, g, b] = rgb(c).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
                return 0.2126 * r + 0.7152 * g + 0.0722 * b;
              };
              const contrast = (a: string, b: string) => {
                const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
                return (x + 0.05) / (y + 0.05);
              };
              if (document.documentElement.scrollWidth > window.innerWidth + 1) out.push(`scrolls sideways (${document.documentElement.scrollWidth}px)`);
              const rtlScript = /[֐-ࣿ]/;
              const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
              for (let n = walker.nextNode(); n; n = walker.nextNode()) {
                const el = n.parentElement;
                const text = n.textContent?.trim();
                if (!el || !text) continue;
                const box = el.getBoundingClientRect();
                if (!box.width || el.closest('[style*="display:none"]')) continue;
                // Text over a background picture depends on the picture (these tests replace pictures with a blank pixel).
                const overPicture = (() => { for (let e: Element | null = el; e; e = e.parentElement) if (getComputedStyle(e).backgroundImage !== 'none') return true; return false; })();
                const cs = getComputedStyle(el);
                if (parseFloat(cs.fontSize) < 11) out.push(`text under 11px: ${text.slice(0, 30)}`);
                if (rtlScript.test(text) && cs.direction !== 'rtl') out.push(`right-to-left text set left to right: ${text.slice(0, 30)}`);
                if (rtlScript.test(text) && cs.textAlign === 'left' && box.width > 120) out.push(`right-to-left text aligned left: ${text.slice(0, 30)}`);
                if (box.right > window.innerWidth + 1) out.push(`text runs off the screen: ${text.slice(0, 30)}`);
                // Readable in light and dark: text against the nearest background behind it.
                const ratio = contrast(cs.color, backgroundOf(el));
                if (ratio < 3 && !overPicture) out.push(`text hard to read (${ratio.toFixed(1)}:1): ${text.slice(0, 30)}`);
              }
              for (const img of Array.from(document.images)) if (img.getBoundingClientRect().right > window.innerWidth + 1) out.push('image wider than the screen');
              return out;
            });
            expect([...new Set(problems)], `${width}px ${colorScheme}`).toEqual([]);
          }
        }
      });
    }
  }
});
