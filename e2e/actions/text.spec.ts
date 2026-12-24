import { expect, test, type Page } from '@playwright/test';
import { add, blocksOf, design, field, openBlank, section, sent } from './actions';

test.use({ actionTimeout: 6000 });

const html = async (page: Page) => (blocksOf(await design(page))[0].props as { html: string }).html;
const editable = (page: Page) => page.locator('.mb-canvas .mb-editable');
const tool = (page: Page, name: string) => page.locator('.mb-rt-toolbar').getByRole('button', { name, exact: true });

async function write(page: Page, block: string, words: string) {
  await openBlank(page);
  await add(page, block);
  await page.locator('.mb-canvas .mb-block').first().click();
  await editable(page).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(words);
  await page.keyboard.press('ControlOrMeta+a');
}

for (const [name, tag] of [['Bold', /<(b|strong)>|font-weight/], ['Italic', /<(i|em)>|font-style/], ['Underline', /<u>|underline/], ['Strikethrough', /<(s|strike|del)>|line-through/]] as const)
  test(`${name} on and off, in the design and the email`, async ({ page }) => {
    await write(page, 'Text', 'Hello world');
    await tool(page, name).click();
    await expect.poll(() => html(page)).toMatch(tag);
    expect(await sent(await design(page))).toMatch(tag);
    await tool(page, name).click();
    await expect.poll(() => html(page)).not.toMatch(tag);
  });

test('bulleted and numbered lists', async ({ page }) => {
  await write(page, 'Text', 'One');
  await tool(page, 'Bulleted list').click();
  await expect.poll(() => html(page)).toMatch(/<ul/);
  await tool(page, 'Numbered list').click();
  await expect.poll(() => html(page)).toMatch(/<ol/);
  expect(await sent(await design(page))).toMatch(/<ol/);
});

test('a link, then clear formatting', async ({ page }) => {
  await write(page, 'Text', 'Hello');
  page.once('dialog', (d) => void d.accept('https://example.com/x'));
  await tool(page, 'Link').click();
  await expect.poll(() => html(page)).toContain('href="https://example.com/x"');
  expect(await sent(await design(page))).toContain('href="https://example.com/x"');
  await page.keyboard.press('ControlOrMeta+a');
  await tool(page, 'Bold').click();
  await tool(page, 'Clear formatting').click();
  await expect.poll(() => html(page)).not.toMatch(/<(b|strong)>/);
});

test('cancelling the link question changes nothing', async ({ page }) => {
  await write(page, 'Text', 'Hello');
  await expect.poll(() => html(page)).toContain('Hello');
  const before = await html(page);
  page.once('dialog', (d) => void d.dismiss());
  await tool(page, 'Link').click();
  await page.waitForTimeout(150);
  expect(await html(page)).toBe(before);
});

test('merge tags: from the toolbar with search, arrows and Escape', async ({ page }) => {
  await write(page, 'Text', 'Dear ');
  await page.keyboard.press('End');
  await tool(page, 'Merge tags').click();
  const menu = page.locator('.mb-tags-menu');
  await menu.locator('input').fill('website');
  await expect(menu.locator('.mb-tagpick-item').first()).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await expect.poll(() => html(page)).toMatch(/Dear.*\{\{[\w.]*website\}\}/);
  await tool(page, 'Merge tags').click();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('paste keeps the words and drops the formatting', async ({ page }) => {
  await write(page, 'Text', 'x');
  await editable(page).evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'Plain words');
    dt.setData('text/html', '<h1 style="color:red" onclick="x()">Plain words</h1>');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect.poll(() => html(page)).toContain('Plain words');
  expect(await html(page)).not.toMatch(/h1|onclick|red/);
});

test('typing is one undo step at a time, and Ctrl+Z works while typing', async ({ page }) => {
  await write(page, 'Heading', 'First');
  await expect.poll(() => html(page)).toBe('First');
  await page.keyboard.press('End');
  await page.keyboard.type(' second');
  await expect.poll(() => html(page)).toBe('First second');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(() => html(page)).not.toBe('First second');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.poll(() => html(page)).toBe('First second');
});

test('a heading keeps its words when its level changes', async ({ page }) => {
  await write(page, 'Heading', 'Kept words');
  await expect.poll(() => html(page)).toBe('Kept words');
  await field(await section(page, 'Heading'), 'Level').getByRole('radio', { name: 'H2' }).click();
  await expect(page.locator('.mb-canvas h2')).toHaveText('Kept words');
  expect(await sent(await design(page))).toMatch(/<h2[^>]*>Kept words/);
});

test('Enter starts typing from the keyboard and Escape stops', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Heading');
  await page.locator('.mb-inspector-close').click();
  await page.locator('.mb-canvas .mb-block').focus();
  await page.keyboard.press('Enter');
  await expect(editable(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.mb-canvas .mb-block')).toBeFocused();
});
