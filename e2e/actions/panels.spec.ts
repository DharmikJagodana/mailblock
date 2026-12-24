import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { add, block, blocksOf, design, field, openBlank, openEditor, rowAt, section, sent } from './actions';
import { selectBody } from '../helpers';

test.use({ actionTimeout: 6000 });

const tool = (page: Page, name: string | RegExp) => page.locator('.mb-tools').getByRole('button', { name });
const languages = async (page: Page) => {
  await page.locator('.mb-lang-menu > button').click();
  await page.getByRole('menuitem', { name: /Manage languages|Add a language/ }).click();
  return page.locator('.mb-languages');
};

test.describe('languages', () => {
  test('add, translate, show on canvas, back, and remove', async ({ page }) => {
    await openBlank(page);
    await add(page, 'Button');
    const p = await languages(page);
    await p.getByRole('combobox', { name: 'Language to add' }).fill('German');
    await page.keyboard.press('Enter');
    await p.getByRole('button', { name: 'Add language' }).click();
    await expect(p).toContainText('added. Translate below');
    await p.getByRole('radio', { name: 'All' }).or(p.getByRole('button', { name: 'All', exact: true })).first().click();
    const box = p.getByRole('textbox', { name: /in de$/ }).first();
    await box.click();
    await page.keyboard.type('Loslegen');
    await expect.poll(async () => JSON.stringify((await design(page)).translations?.de)).toContain('Loslegen');
    await p.locator('.mb-lang', { hasText: 'German' }).getByRole('button', { name: 'Show on canvas' }).click();
    await expect(page.locator('.mb-canvas')).toContainText('Loslegen');
    await page.getByRole('button', { name: /^Back to/ }).click();
    await expect(page.locator('.mb-canvas')).toContainText('Get started');
    // A change to the main text marks the translation; "Still correct" clears it.
    await block(page, 'Get started').click();
    const label = field(await section(page, 'Button'), 'Label').locator('[contenteditable=true]');
    await label.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' now');
    await languages(page);
    await expect(p).toContainText('1 out of date');
    await p.getByRole('button', { name: 'Still correct' }).click();
    await expect(p).toContainText('Everything is translated and up to date.');
    await p.getByRole('radio', { name: 'All' }).or(p.getByRole('button', { name: 'All', exact: true })).first().click();
    await expect(p.locator('.mb-tr').first()).toBeVisible();
    const li = p.locator('.mb-lang', { hasText: 'German' });
    await li.getByRole('button', { name: 'Remove', exact: true }).click();
    await li.getByRole('button', { name: 'Remove German?' }).click();
    await expect.poll(async () => Object.keys((await design(page)).translations ?? {})).toEqual([]);
  });

  test('a translation can be typed in the To do list', async ({ page }) => {
    await openBlank(page);
    await add(page, 'Button');
    const p = await languages(page);
    await p.getByRole('combobox', { name: 'Language to add' }).fill('German');
    await page.keyboard.press('Enter');
    await p.getByRole('button', { name: 'Add language' }).click();
    await p.getByRole('textbox', { name: /in de$/ }).first().click();
    await page.keyboard.type('Loslegen');
    await expect.poll(async () => JSON.stringify((await design(page)).translations?.de), { timeout: 2000 }).toContain('Loslegen');
  });

  test('typing on the canvas in another language changes only that language', async ({ page }) => {
    await openEditor(page);
    await page.locator('.mb-lang-menu > button').click();
    await page.getByRole('menuitemradio', { name: /Deutsch/ }).click();
    const h = block(page, 'Ihr Angebot ist fertig');
    await h.click();
    await h.locator('[contenteditable=true]').click();
    await page.keyboard.press('End');
    await page.keyboard.type('!!');
    await expect.poll(async () => JSON.stringify((await design(page)).translations?.de)).toContain('fertig!!');
    await page.getByRole('button', { name: /^Back to/ }).click();
    await expect(page.locator('.mb-canvas')).toContainText('Your quote is ready');
    await expect(page.locator('.mb-canvas')).not.toContainText('ready!!');
  });

  test('export for a translator, change the file, import it; a broken file says so', async ({ page }) => {
    await openEditor(page);
    const p = await languages(page);
    await p.locator('.mb-lang-main', { hasText: /German|Deutsch/ }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), p.getByRole('button', { name: 'Export for translator' }).click()]);
    expect(dl.suggestedFilename()).toBe('translation-de.json');
    const file = readFileSync((await dl.path())!, 'utf8').replace('Ihr Angebot ist fertig', 'Angebot steht bereit');
    await p.locator('input[type=file]').setInputFiles({ name: 't.json', mimeType: 'application/json', buffer: Buffer.from(file) });
    await expect(p.locator('.mb-lang-message')).toContainText('translations imported');
    await expect.poll(async () => JSON.stringify((await design(page)).translations?.de)).toContain('Angebot steht bereit');
    await p.locator('input[type=file]').setInputFiles({ name: 't.json', mimeType: 'application/json', buffer: Buffer.from('{nope') });
    await expect(p.locator('.mb-lang-message')).toContainText('couldn’t be read');
    await p.getByRole('button', { name: 'Close' }).click();
    await expect(p).toBeHidden();
  });
});

test.describe('data', () => {
  test('required, description, example, jump to where it is used, download and copy', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openEditor(page);
    await tool(page, 'Data this email needs').click();
    const p = page.locator('.mb-data-panel');
    const f = p.locator('.mb-contract-field', { hasText: 'item.close_date' }).first();
    const req = f.locator('.mb-toggle input');
    const was = await req.isChecked();
    await f.locator('.mb-toggle').click();
    await expect(req).toBeChecked({ checked: !was });
    await f.locator('.mb-contract-name').click();
    await field(f, 'Description').locator('input').fill('When it ends');
    await field(f, 'Example').locator('input').fill('2027-01-01');
    await p.getByRole('button', { name: 'Copy JSON Schema' }).click();
    await expect(p.getByRole('button', { name: 'Copied' })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('When it ends');
    const [dl] = await Promise.all([page.waitForEvent('download'), p.getByRole('button', { name: 'Download' }).click()]);
    expect(readFileSync((await dl.path())!, 'utf8')).toBe(copied);
    await f.locator('.mb-contract-used').click();
    await expect(page.locator('.mb-canvas .is-selected').first()).toBeVisible();
  });

  test('check pasted data: missing values, wrong JSON, all there', async ({ page }) => {
    await openBlank(page);
    await add(page, 'Data field');
    await tool(page, 'Data this email needs').click();
    const p = page.locator('.mb-data-panel');
    const paste = p.locator('textarea');
    const result = p.locator('.mb-data-check[role=status]');
    const go = p.getByRole('button', { name: 'Check', exact: true });
    await expect(go).toBeDisabled();
    await paste.fill('{}');
    await go.click();
    await expect(result).toContainText('missing or empty');
    await paste.fill('[1]');
    await go.click();
    await expect(result).toContainText('Expected an object');
    await paste.fill('{oops');
    await go.click();
    await expect(result.locator('.is-error')).toBeVisible();
    await paste.fill('{"item":{"name":"Acme"}}');
    await go.click();
    await expect(result).toContainText('Everything this email needs is there.');
  });
});

test.describe('check', () => {
  test('one-click fixes, jump to a field, and the problem button', async ({ page }) => {
    await openBlank(page);
    await add(page, 'Image');
    await field(await section(page, 'Image'), 'Image URL').locator('input').first().fill('http://localhost:5198/sample-photo.jpg');
    await tool(page, /^Check/).click();
    const p = page.locator('.mb-quality');
    await p.getByRole('button', { name: 'Add alt text' }).click();
    await expect(field(page.locator('.mb-inspector'), 'Alt text').locator('[contenteditable=true]')).toBeFocused();
    await tool(page, /^Check/).click();
    await p.getByRole('button', { name: 'Mark as decorative' }).click();
    await expect.poll(async () => (blocksOf(await design(page))[0].props as { decorative?: boolean }).decorative).toBe(true);
    await p.getByRole('button', { name: 'Add preheader' }).click();
    await expect(field(page.locator('.mb-inspector'), 'Preheader').locator('[contenteditable=true]')).toBeFocused();
    await tool(page, /^Check/).click();
    await p.getByRole('button', { name: 'Set to English' }).click();
    await expect.poll(async () => (await design(page)).body.lang).toBe('en');
    await p.locator('.mb-issue-main').first().click();
    await p.getByRole('button', { name: 'Close' }).click();
    await expect(p).toBeHidden();
  });

  test('the marker on a block opens its problem and fixes it; the counter goes to the next one', async ({ page }) => {
    await openBlank(page);
    await add(page, 'Image');
    await add(page, 'Button');
    await page.locator('.mb-problems').click();
    const pop = page.locator('.mb-issue-pop');
    await expect(pop).toBeVisible();
    const first = await pop.innerText();
    await page.locator('.mb-problems').click();
    await expect.poll(() => pop.innerText()).not.toBe(first);
    await page.keyboard.press('Escape');
    await field(page.locator('.mb-inspector'), 'Label').first().waitFor().catch(() => {});
    const dot = block(page, '').and(page.locator('[aria-label^="Image"]')).locator('.mb-issue-dot');
    await dot.click();
    await pop.getByRole('button', { name: 'Mark as decorative' }).click();
    await expect.poll(async () => (blocksOf(await design(page)).find((b) => b.type === 'image')!.props as { decorative?: boolean }).decorative).toBe(true);
  });
});

test('preview: every tab, device, colour mode, template language, sample data, copy and close', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openEditor(page);
  await page.locator('.pg-bar').getByRole('button', { name: 'Preview' }).click();
  const d = page.getByRole('dialog', { name: 'Preview' });
  const b = (name: string) => d.getByRole('button', { name, exact: true });
  const frame = d.locator('iframe');
  await expect(frame).toBeVisible({ timeout: 15_000 });
  const src = () => frame.getAttribute('srcdoc');
  const light = await src();
  await b('Mobile').click();
  await expect.poll(async () => (await frame.boundingBox())!.width).toBe(375);
  await b('Desktop').click();
  await b('Dark').click();
  await expect.poll(src).not.toBe(light);
  await b('Inverted').click();
  await expect.poll(src).toContain('invert(1)');
  await b('Light').click();
  await expect.poll(src).toBe(light);
  await d.locator('.mb-toggle').click();
  await expect.poll(async () => (await frame.count()) && (await src())).toContain('{{item.');
  await d.locator('.mb-toggle').click();
  await b('HTML').click();
  await expect(d.locator('textarea')).toHaveValue(/<!doctype html>/i);
  await b('Copy').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await d.locator('textarea').inputValue());
  await b('Plain text').click();
  await expect(d.locator('textarea')).toHaveValue(/Your quote is ready/i);
  await b('Template').click();
  await expect(d.locator('textarea')).toHaveValue(/\{%/, { timeout: 10_000 });
  await b('Handlebars').click();
  await expect(d.locator('textarea')).toHaveValue(/\{\{#/, { timeout: 10_000 });
  await b('Close').click();
  await expect(d).toBeHidden();
  await page.locator('.pg-bar').getByRole('button', { name: 'Preview' }).click();
  await expect(d).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
});

test.describe('history', () => {
  test('save, see the change, jump to it, compare on a phone, restore, undo', async ({ page }) => {
    await openEditor(page);
    await block(page, 'Your quote is ready').click();
    await field(await section(page, 'Heading'), 'Size').locator('input').fill('40');
    await page.locator('.pg-bar').getByRole('button', { name: /^Save/ }).click();
    await expect(page.locator('.pg-title')).toContainText('Saved as v4');
    await page.locator('.pg-bar').getByRole('button', { name: 'History' }).click();
    const p = page.locator('.mb-history');
    await expect(p.locator('.mb-version').first()).toContainText('v4');
    await p.getByRole('button', { name: 'Load older versions' }).click();
    await p.locator('.mb-version', { hasText: 'v3' }).click();
    await p.locator('.mb-change-link').first().click();
    await expect(page.locator('.mb-canvas .is-selected')).toBeVisible();
    await p.getByRole('button', { name: 'Compare side by side' }).click();
    const d = page.getByRole('dialog', { name: 'Compare versions' });
    await expect(d.locator('iframe')).toHaveCount(2, { timeout: 15_000 });
    await d.getByRole('button', { name: 'Mobile' }).click();
    await expect(d.locator('iframe').first()).toHaveCSS('width', '375px');
    await d.getByRole('button', { name: 'Restore v3' }).click();
    await expect(d).toBeHidden();
    await expect(page.locator('.mb-canvas h1, .mb-canvas h2').filter({ hasText: 'Your quote is ready' })).toHaveCSS('font-size', '26px');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.locator('.mb-canvas h1, .mb-canvas h2').filter({ hasText: 'Your quote is ready' })).toHaveCSS('font-size', '40px');
    await p.getByRole('button', { name: 'Close' }).click();
    await expect(p).toBeHidden();
  });
});

test.describe('components', () => {
  test('insert as a link and as a copy; versions, own content, detach', async ({ page }) => {
    await openBlank(page);
    await page.getByRole('tab', { name: 'Rows' }).click();
    const item = page.locator('.mb-component-item', { hasText: 'Brand header' });
    await item.getByRole('button', { name: 'Link' }).click();
    await expect(page.locator('.mb-canvas .mb-linked')).toHaveCount(1);
    await expect(page.locator('.mb-inspector-head')).toContainText('Linked component');
    const ref = async () => (await design(page)).rows.find((r) => r.component)?.component;
    const s = await section(page, 'Brand header');
    await field(s, 'Version').locator('select').selectOption('v1');
    await expect.poll(async () => String((await ref())?.version)).toBe('v1');
    await field(await section(page, 'Content for this template'), 'Header title').locator('input, textarea').fill('My own title');
    await expect(page.locator('.mb-canvas .mb-linked')).toContainText('My own title');
    await page.getByRole('button', { name: 'Detach (make a copy)' }).click();
    await expect(page.locator('.mb-canvas .mb-linked')).toHaveCount(0);
    await expect(page.locator('.mb-canvas')).toContainText('My own title');
    await page.locator('.mb-inspector-close').click();
    await page.getByRole('tab', { name: 'Rows' }).click();
    const rows = await page.locator('.mb-canvas .mb-row').count();
    await item.getByRole('button', { name: 'Copy' }).click();
    await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(rows + 1);
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(item).toBeVisible();
  });

  test('save a row as a component, then a new version of it, and one version for every use', async ({ page }) => {
    await openBlank(page);
    await add(page, 'Heading');
    await page.locator('.mb-block-toolbar').getByRole('button', { name: 'Select row' }).click();
    let s = await section(page, 'Save as central component');
    await field(s, 'Name').locator('input').fill('My banner');
    await field(s, 'Version note').locator('input').fill('First');
    await s.locator('.mb-toggle').click();
    await s.getByRole('button', { name: 'Save component' }).click();
    await expect(s).toContainText(/Saved .* v1\./);
    await expect(page.locator('.mb-canvas .mb-linked')).toHaveCount(0);
    await field(s, 'Save to').locator('select').selectOption({ label: 'New version of My banner (now v1)' });
    await s.locator('.mb-toggle').click();
    await s.getByRole('button', { name: 'Save new version' }).click();
    await expect(page.locator('.mb-canvas .mb-linked')).toHaveCount(1);
    await expect(page.locator('.mb-canvas .mb-linked')).toContainText('v2');
    await page.locator('.mb-inspector-close').click();
    await page.getByRole('tab', { name: 'Rows' }).click();
    await page.locator('.mb-component-item', { hasText: 'My banner' }).getByRole('button', { name: 'Link' }).click();
    await expect(page.locator('.mb-canvas .mb-linked')).toHaveCount(2);
    s = page.locator('.mb-inspector .mb-section').first();
    await field(s, 'Version').locator('select').selectOption('v1');
    await s.getByRole('button', { name: 'Use this version for all 2 uses here' }).click();
    await expect.poll(async () => (await design(page)).rows.filter((r) => r.component).map((r) => String(r.component!.version))).toEqual(['v1', 'v1']);
  });

  test('a linked row moves and goes away from its toolbar', async ({ page }) => {
    await openEditor(page);
    const linked = page.locator('.mb-canvas .mb-linked');
    await linked.first().click({ position: { x: 30, y: 10 } });
    const bar = linked.first().locator('> .mb-row-toolbar');
    await bar.getByRole('button', { name: 'Move down' }).click();
    await expect(rowAt(page, 0)).toContainText('Your quote is ready');
    await linked.first().locator('> .mb-row-toolbar').getByRole('button', { name: 'Remove from this template' }).click();
    await expect(linked).toHaveCount(1);
  });
});

test('appearance: light, dark, system and compact', async ({ page }) => {
  await openEditor(page);
  const ed = page.locator('.mb-editor');
  for (const [name, v] of [['Dark', 'dark'], ['System', 'system'], ['Light', 'light']]) {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('menuitemradio', { name }).click();
    await expect(ed).toHaveAttribute('data-mb-theme', v);
  }
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Compact' }).click();
  await expect(ed).toHaveAttribute('data-mb-density', 'compact');
});

test('menus work with the keyboard', async ({ page }) => {
  await openEditor(page);
  const more = page.getByRole('button', { name: 'More', exact: true });
  await more.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: 'Light' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem', { name: 'Keyboard shortcuts' })).toBeFocused();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: 'Dark' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
});

test('the whole email survives a save and a reload', async ({ page }) => {
  await openEditor(page);
  await selectBody(page);
  await field(await section(page, 'General'), 'Content width').locator('input').fill('640');
  await expect.poll(async () => (await design(page))?.body.width).toBe(640);
  const before = await sent(await design(page));
  await page.reload();
  await expect(page.locator('.mb-canvas .mb-row').first()).toBeVisible();
  await expect.poll(async () => Math.round((await page.locator('.mb-email').boundingBox())!.width)).toBe(640);
  expect(await sent(await design(page))).toBe(before);
});
