import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { EDITOR_MESSAGES } from '../src/editor/messages';
import { openEditor } from './helpers';

/**
 * Opens the editor in the playground's pseudo language, which wraps every
 * translated string in [brackets], then walks through its panels. Any text a
 * person can see or a screen reader can hear that has no brackets skipped the
 * translation lookup, unless it is data from the sample email (names, field
 * labels, sample values) or a date or number the browser formatted.
 */

const playground = join(dirname(fileURLToPath(import.meta.url)), '../playground');
const corpus = readdirSync(playground)
  .filter((f) => /\.(ts|tsx)$/.test(f))
  .map((f) => readFileSync(join(playground, f), 'utf8'))
  .join('\n')
  .toLowerCase();

const intlWords = new Set<string>();
for (let m = 0; m < 12; m++)
  for (const month of ['long', 'short'] as const) intlWords.add(new Intl.DateTimeFormat('en', { month }).format(new Date(2026, m, 1)).toLowerCase());
for (let d = 0; d < 7; d++) for (const weekday of ['long', 'short'] as const) intlWords.add(new Intl.DateTimeFormat('en', { weekday }).format(new Date(2026, 0, 4 + d)).toLowerCase());
for (const w of ['am', 'pm', 'at', 'px', 'kb', 'utc', 'usd', 'gmt', 'en', 'english', 'deutsch']) intlWords.add(w);

/** True when every word outside [brackets] is sample data or browser formatting. */
function isData(s: string): boolean {
  let rest = s;
  // Strip [translated] parts, innermost first: [[Heading], selected].
  for (let prev = ''; prev !== rest; ) (prev = rest), (rest = rest.replace(/\[[^[\]]*\]/g, ' '));
  const words = rest.match(/\p{L}{2,}/gu) ?? [];
  return words.every((w) => intlWords.has(w.toLowerCase()) || corpus.includes(w.toLowerCase()));
}

async function untranslated(page: Page): Promise<string[]> {
  await page.waitForTimeout(250);
  return page.evaluate(() => {
    const out: string[] = [];
    const root = document.querySelector('.mb-editor')!;
    // The email itself and code views are content, not editor text.
    const skip = (el: Element) => !!el.closest('.mb-email, .mb-email-frame, .mb-preview-html, iframe, .mb-code, [contenteditable], [translate="no"]');
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walker.nextNode())) {
      const text = (n.textContent ?? '').trim();
      const el = n.parentElement;
      if (!text || !/\p{L}{2}/u.test(text) || !el || skip(el) || !el.getClientRects().length) continue;
      out.push(text);
    }
    for (const el of root.querySelectorAll('[aria-label],[title],[placeholder],[alt],[data-placeholder]')) {
      if (skip(el) && !el.matches('.mb-email [aria-label]')) continue;
      for (const a of ['aria-label', 'title', 'placeholder', 'alt', 'data-placeholder']) {
        const v = el.getAttribute(a);
        if (v && /\p{L}{2}/u.test(v) && !/^\{\{/.test(v)) out.push(`@${a}: ${v}`);
      }
    }
    return out;
  });
}

test.describe('every editor string goes through the translation lookup', () => {
  test('pseudo language shows no raw English', async ({ page }) => {
    test.setTimeout(120_000);
    await openEditor(page, { 'mb-ui-locale': 'pseudo' });
    const found = new Map<string, string>();
    const collect = async (state: string) => {
      if (process.env.DEBUG_SWEEP) console.log('state', state);
      for (const s of await untranslated(page)) {
        const plain = s.replace(/^@[\w-]+: /, '');
        if (!isData(plain) && !found.has(s)) found.set(s, state);
      }
    };
    const tryDo = async (f: () => Promise<unknown>) => f().catch(() => {});

    await collect('start');
    for (const tab of await page.locator('.mb-sidebar [role=tab]:visible').all()) {
      await tab.click({ timeout: 1500 }).catch(() => {});
      await collect('sidebar tab');
    }
    const blocks = await page.locator('.mb-canvas .mb-block').count();
    for (let i = 0; i < Math.min(blocks, 16); i++) {
      await tryDo(() => page.locator('.mb-canvas .mb-block').nth(i).click({ timeout: 1500 }));
      for (const h of await page.locator('.mb-inspector .mb-section-head[aria-expanded=false]:visible').all()) await h.click({ timeout: 1000 }).catch(() => {});
      await collect(`block ${i}`);
    }
    await tryDo(() => page.locator('.mb-canvas').click({ position: { x: 6, y: 6 } }));
    for (const h of await page.locator('.mb-inspector .mb-section-head[aria-expanded=false]:visible').all()) await h.click({ timeout: 1000 }).catch(() => {});
    await collect('email settings');
    for (const b of await page.locator('.mb-topbar button[aria-pressed]:visible').all()) {
      await tryDo(() => b.click({ timeout: 1500 }));
      await collect('panel');
      await tryDo(() => b.click({ timeout: 1500 }));
    }
    for (const m of await page.locator('.mb-topbar .mb-menu-btn:visible').all()) {
      await tryDo(() => m.click({ timeout: 1500 }));
      await collect('menu');
      if (process.env.DEBUG_SWEEP) console.log('collected menu');
      await page.keyboard.press('Escape');
      if (process.env.DEBUG_SWEEP) console.log('escaped');
    }
    if (process.env.DEBUG_SWEEP) console.log('menus done');
    await tryDo(() => page.keyboard.press('?'));
    await collect('shortcuts');
    await page.keyboard.press('Escape');

    const list = [...found].map(([s, where]) => `${where}: ${s}`);
    expect(list, `Text that skips t():\n${list.join('\n')}`).toEqual([]);

    // Every key the editor looked up at run time is in the catalog translators get.
    const keys: string[] = await page.evaluate(() => [...((window as unknown as { __mbKeys?: Set<string> }).__mbKeys ?? [])]);
    expect(keys.length).toBeGreaterThan(100);
    const catalog = new Set(EDITOR_MESSAGES);
    // Strings the host app passes in (custom block fields, theme names) are the host's to translate.
    const unknown = [...new Set(keys)].filter((k) => !catalog.has(k) && !corpus.includes(k.toLowerCase()));
    expect(unknown, 'looked up at run time but missing from EDITOR_MESSAGES').toEqual([]);
  });
});
