import { expect, type Locator, type Page } from '@playwright/test';
import type { Block, EmailDesign, Row } from '../../src/types/design';
import { renderEmail } from '../../src/render/node';
import { dealSchema, renderData } from '../../test/fixtures/deal';
import { openEditor } from '../helpers';

export const KEY = 'mailblocks-playground-design-v7';

/** The design as the editor last reported it to the app (null before the first edit). */
export const design = (page: Page): Promise<EmailDesign> => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);
export const blocksOf = (d: EmailDesign): Block[] => d.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks));
export const lastOf = <T = Record<string, unknown>>(d: EmailDesign, type: string): Block & { props: T } => blocksOf(d).filter((b) => b.type === type).at(-1) as never;
export const text = (html: unknown) => String(html).replace(/<[^>]+>/g, '');

/** The email a reader gets for this design. Ids and times that differ per render are dropped. */
export async function sent(d: EmailDesign): Promise<string> {
  const customBlocks = { 'promo-code': { toHtml: (v: Record<string, unknown>, c: { resolve: (x: unknown) => string }) => `<p style="color:${c.resolve(v.color)}">${c.resolve(v.title)}|${c.resolve(v.code)}|${c.resolve(v.note)}</p>` } };
  const r = await renderEmail(d, { data: renderData, schema: dealSchema, customBlocks } as never);
  return r.html;
}

/** An empty email with one empty row, so each test sees only what it adds. */
export async function openBlank(page: Page) {
  const errors = await openStarter(page);
  await page.locator('.mb-starter-card.is-blank').click();
  await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(1);
  return errors;
}

export async function openStarter(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?empty=1');
  await expect(page.locator('.mb-starter')).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  await page.goto('/?empty=1');
  await expect(page.locator('.mb-starter')).toBeVisible();
  return errors;
}

/** Add a block by searching for it, the quickest way from anywhere. */
export async function add(page: Page, name: string) {
  await page.locator('.mb-topbar').click({ position: { x: 300, y: 4 } });
  await page.keyboard.press('/');
  const search = page.locator('.mb-palette-search');
  await expect(search).toBeFocused();
  await search.fill(name);
  await page.locator('.mb-palette-item', { hasText: new RegExp(`${name}$`) }).first().click();
  await expect(page.locator('.mb-inspector-head')).toBeVisible();
}

export async function section(page: Page, title: string): Promise<Locator> {
  const sec = page.locator(`.mb-inspector [data-mb-section="${title}"]`).first();
  const head = sec.locator('.mb-section-head');
  await expect(head).toBeVisible();
  if ((await head.getAttribute('aria-expanded')) === 'false') await head.click();
  return sec;
}
export const field = (root: Locator, name: string) => root.locator(`[data-mb-field="${name}"]`).first();

/** The email as drawn on the canvas, without the editor's own markers and toolbars. */
export const canvasHtml = (page: Page) =>
  page.locator('.mb-email').evaluate((el) => {
    const c = el.cloneNode(true) as HTMLElement;
    c.querySelectorAll('.mb-issue-marker, .mb-node-toolbar, .mb-rt-toolbar, .mb-hover-drag').forEach((x) => x.remove());
    return c.innerHTML;
  });

/** Row on the canvas, by position. Linked rows hold rows of their own, which don't count. */
export const rowAt = (page: Page, i: number) => page.locator('.mb-canvas .mb-row:not(.mb-linked-body .mb-row)').nth(i);
export const block = (page: Page, hasText: string) => page.locator('.mb-canvas .mb-block', { hasText }).first();

export async function selectRowOf(page: Page, hasText: string) {
  await block(page, hasText).click();
  await block(page, hasText).locator('.mb-block-toolbar').getByRole('button', { name: 'Select row' }).click();
  await expect(page.locator('.mb-inspector-head')).toContainText(/^Row/);
}

export async function drag(page: Page, from: Locator, to: Locator, at: 'top' | 'bottom' | 'middle' = 'middle') {
  await from.scrollIntoViewIfNeeded();
  await from.hover();
  const a = (await from.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 6, { steps: 3 });
  const b = (await to.boundingBox())!;
  const y = at === 'top' ? b.y + 1 : at === 'bottom' ? b.y + b.height - 1 : b.y + b.height / 2;
  await page.mouse.move(b.x + b.width / 2, y, { steps: 8 });
  await page.waitForTimeout(80);
  await page.mouse.up();
}

export const names = (page: Page) => page.locator('.mb-canvas .mb-block:not(.mb-linked-body .mb-block)').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? '').replace(', selected', '')));
export const rowIds = (page: Page) => page.locator('.mb-canvas [data-node-id].mb-row:not(.mb-linked-body .mb-row)').evaluateAll((els) => els.map((e) => e.getAttribute('data-node-id')));
export type { Row };
export { openEditor };

/** Back to the panel's tabs, if a block's settings are open. */
export async function closeSettings(page: Page) {
  const close = page.locator('.mb-inspector-close');
  if (await close.isVisible()) await close.click();
}
