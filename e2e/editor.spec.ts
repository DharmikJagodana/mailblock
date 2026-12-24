import { expect, test } from '@playwright/test';
import { blockCount, openEditor, openSection, selectBody } from './helpers';

test.describe('editing', () => {
  test('loads the demo email without errors', async ({ page }) => {
    const errors = await openEditor(page);
    await expect(page.locator('.mb-editor')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('.mb-canvas')).toContainText('Your quote is ready');
    expect(errors).toEqual([]);
  });

  test('adds a block from the palette, then undo and redo', async ({ page }) => {
    await openEditor(page);
    const before = await blockCount(page);
    await page.locator('.mb-palette-item', { hasText: 'Divider' }).click();
    await expect.poll(() => blockCount(page)).toBe(before + 1);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(() => blockCount(page)).toBe(before);
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await expect.poll(() => blockCount(page)).toBe(before + 1);
  });

  test('reports what changed, unsaved changes and Ctrl+S to the app', async ({ page }) => {
    await openEditor(page);
    const events = () => page.evaluate(() => ((window as unknown as { __mbEvents?: { type: string }[] }).__mbEvents ?? []).map((e) => JSON.stringify(e)));
    await expect(page.locator('.pg-title')).toContainText('No unsaved changes');
    await page.locator('.mb-palette-item', { hasText: 'Divider' }).click();
    await expect(page.locator('.pg-title')).toContainText('Unsaved changes');
    await expect.poll(events).toContainEqual(expect.stringContaining('"type":"change","source":"edit","language":null,"changes":["Row'));
    expect(await events()).toContainEqual('{"type":"dirty","dirty":true}');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    // Back to the design as loaded: nothing left to save.
    await expect.poll(events).toContainEqual('{"type":"dirty","dirty":false}');
    await expect.poll(events).toContainEqual(expect.stringContaining('"source":"undo"'));
    await page.getByRole('button', { name: 'Redo', exact: true }).click();
    await page.locator('.mb-canvas').click({ position: { x: 6, y: 6 } });
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.pg-title')).toContainText(/Saved as v\d+/);
    await expect.poll(events).toContainEqual(expect.stringMatching(/"type":"save"/));
    expect((await events()).at(-1)).toBe('{"type":"dirty","dirty":false}');
  });

  test('Ctrl+S saves while typing in a text block', async ({ page }) => {
    await openEditor(page);
    const saves = () => page.evaluate(() => ((window as unknown as { __mbEvents?: { type: string }[] }).__mbEvents ?? []).filter((e) => e.type === 'save').length);
    const heading = page.locator('.mb-canvas .mb-block', { hasText: 'Your quote is ready' }).first();
    await heading.click();
    await heading.locator('[contenteditable="true"]').first().click();
    await page.keyboard.press('End');
    await page.keyboard.type(' today');
    // Still typing: focus is in the text.
    await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.isContentEditable)).toBe(true);
    await page.keyboard.press('ControlOrMeta+s');
    await expect(page.locator('.pg-title')).toContainText(/Saved as v\d+/);
    await expect.poll(saves).toBe(1);
  });

  test('restoring a version from History is an unsaved edit that can be undone', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('button', { name: 'History', exact: true }).click();
    const panel = page.locator('.mb-history');
    await panel.locator('.mb-version').filter({ hasText: 'v2' }).click();
    const dirty = () => page.evaluate(() => ((window as unknown as { __mbEvents?: { type: string; dirty?: boolean }[] }).__mbEvents ?? []).filter((e) => e.type === 'dirty').at(-1)?.dirty ?? false);
    await panel.getByRole('button', { name: /^Restore/ }).click();
    await expect.poll(dirty).toBe(true);
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(dirty).toBe(false);
  });

  test('history loads versions a page at a time and compares any two', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('button', { name: 'History', exact: true }).click();
    const panel = page.locator('.mb-history');
    const versions = panel.locator('.mb-version');
    // The playground asks for two at a time.
    await expect(versions).toHaveCount(2);
    await panel.getByRole('button', { name: 'Load older versions' }).click();
    await expect(versions).toHaveCount(3);
    await expect(panel.getByRole('button', { name: 'Load older versions' })).toHaveCount(0);
    await versions.filter({ hasText: 'v1' }).click();
    await expect(panel).toContainText('Changed since v1');
    await panel.getByRole('combobox', { name: 'Compare with' }).selectOption('2');
    await expect(panel).toContainText('Changes from v1 to v2');
    await expect(panel.locator('.mb-changes li').first()).toBeVisible();
    await panel.getByRole('button', { name: 'Compare side by side' }).click();
    const dialog = page.getByRole('dialog', { name: 'Compare versions' });
    await expect(dialog.locator('figcaption').first()).toContainText('v1');
    await expect(dialog.locator('figcaption').nth(1)).toContainText('v2');
    await page.keyboard.press('Escape');
  });

  test('the subject is part of the design, translated with it, and switching language is reported', async ({ page }) => {
    await openEditor(page);
    const events = () => page.evaluate(() => ((window as unknown as { __mbEvents?: unknown[] }).__mbEvents ?? []).map((e) => JSON.stringify(e)));
    await page.locator('.mb-lang-menu > button').click();
    await page.getByRole('menuitemradio', { name: /Deutsch|German/ }).click();
    await expect.poll(events).toContainEqual('{"type":"language","language":"de"}');
    await selectBody(page);
    await expect(page.locator('.mb-inspector [data-mb-field="Subject"]')).toContainText('Ihr Angebot für');
    await page.getByRole('button', { name: /^Back to/ }).click();
    await expect.poll(events).toContainEqual('{"type":"language","language":null}');
    await expect(page.locator('.mb-inspector [data-mb-field="Subject"]')).toContainText('Your quote for');
  });

  test('selecting a block shows its settings', async ({ page }) => {
    await openEditor(page);
    await page.locator('.mb-canvas .mb-block', { hasText: 'Your quote is ready' }).first().click();
    await expect(page.locator('.mb-inspector')).toContainText('Level');
    await page.keyboard.press('Escape');
  });

  test('merge tag picker inserts a chip, and the chip takes a date format', async ({ page }) => {
    await openEditor(page);
    await selectBody(page);
    const subject = page.locator('.mb-inspector [data-mb-field="Subject"]');
    await subject.locator('.mb-tagfield-btn').click();
    await page.keyboard.type('close');
    await page.keyboard.press('Enter');
    const panel = page.locator('.mb-tagformat');
    await expect(panel).toBeVisible();
    await panel.locator('[data-mb-field="Date format"] select').selectOption('long');
    await panel.getByRole('button', { name: 'Apply' }).click();
    await expect(subject.locator('.mb-tagchip.has-format')).toHaveText(/Close date · Long/);
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('mailblocks-playground-design-v7') ?? '{}').meta?.subject)).toContain('{{item.close_date | date: "long"}}');
    // Clicking the chip opens its format again with the saved value.
    await subject.locator('.mb-tagchip.has-format').click();
    await expect(panel.locator('[data-mb-field="Date format"] select')).toHaveValue('long');
  });

  test('the email locale changes how dates show on the canvas', async ({ page }) => {
    await openEditor(page);
    await selectBody(page);
    await openSection(page, 'Dates and numbers');
    await page.locator('.mb-inspector [data-mb-field="Locale"] input').fill('de-DE');
    await page.keyboard.press('Enter');
    await page.locator('.mb-inspector [data-mb-field="Date format"] select').first().selectOption('long');
    await expect(page.locator('.mb-canvas')).toContainText('31. Dezember 2026');
    await expect(page.locator('.mb-format-preview')).toContainText('Dezember');
  });

  test('check panel lists problems', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('button', { name: /^Check/ }).click();
    await expect(page.locator('.mb-issues').first()).toBeVisible();
  });

  test('preview renders the email', async ({ page }) => {
    await openEditor(page);
    await page.locator('.pg-bar').getByRole('button', { name: 'Preview', exact: true }).click();
    const frame = page.frameLocator('iframe').first();
    await expect(frame.locator('body')).toContainText('Your quote is ready', { timeout: 15_000 });
  });

  test('preview switches between language versions', async ({ page }) => {
    await openEditor(page);
    await page.locator('.pg-bar').getByRole('button', { name: 'Preview', exact: true }).click();
    const frame = page.frameLocator('iframe').first();
    await expect(frame.locator('body')).toContainText('Your quote is ready', { timeout: 15_000 });
    await page.getByRole('combobox', { name: 'Language version' }).selectOption('de');
    await expect(frame.locator('body')).toContainText('Ihr Angebot ist fertig', { timeout: 15_000 });
    await expect(frame.locator('html')).toHaveAttribute('lang', 'de');
  });
  test('subject wraps, counts, and opens a large editor with an inbox preview', async ({ page }) => {
    await openEditor(page);
    await selectBody(page);
    const field = page.locator('.mb-inspector [data-mb-field="Subject"]');
    const text = field.locator('[contenteditable=true]');
    await expect(field.locator('.mb-tagfield-count')).toHaveText(/\d+ \/ 60/);
    // The sample subject ends with a merge tag: End then typing still adds text after it.
    await text.click({ position: { x: 12, y: 12 } });
    await page.keyboard.press('End');
    await page.keyboard.type(', with enough extra words to run past what an inbox shows');
    await expect(field.locator('.mb-tagfield-count')).toContainText('over the 60');
    await expect(text).toHaveClass(/is-wrap/);
    await page.keyboard.press('Control+Shift+E');
    const dialog = page.getByRole('dialog', { name: 'Subject and preheader' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.mb-inbox-row.is-phone')).toContainText('with enough extra words');
    await expect(dialog.locator('[data-mb-field="Subject"] [contenteditable=true]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(text).toBeFocused();
    await field.getByRole('button', { name: 'Open large editor' }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(dialog).toBeHidden();
  });
  test('list items, table cells and the countdown date get controls that fit', async ({ page }) => {
    await openEditor(page);
    // The editor takes keys once it has been clicked.
    await page.getByRole('tab', { name: 'Content' }).click();
    const add = async (name: string) => {
      // "/" brings the block search back, also from the settings of the block added before.
      await page.keyboard.press('/');
      await expect(page.locator('.mb-palette-search')).toBeFocused();
      await page.keyboard.type(name);
      await page.keyboard.press('Enter');
    };
    await add('Menu');
    const cards = page.locator('.mb-inspector .mb-item-card');
    await expect(cards).toHaveCount(3);
    const first = await cards.first().getAttribute('aria-label');
    await cards.first().getByRole('button', { name: 'Move down' }).click();
    await expect(cards.nth(1)).toHaveAttribute('aria-label', first!);
    await add('Table');
    await page.getByRole('button', { name: 'Edit cells in a large view' }).click();
    const dialog = page.getByRole('dialog', { name: 'Table cells' });
    await expect(dialog.locator('.mb-table-grid.is-large')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await add('Countdown');
    const when = page.locator('.mb-inspector [data-mb-field="Ends at"] input[type="datetime-local"]');
    await when.fill('2027-01-15T09:30');
    await expect(when).toHaveValue('2027-01-15T09:30');
  });
  test('one panel: tabs, block settings in their place, and a handle that folds it away', async ({ page }) => {
    await openEditor(page);
    const dock = page.locator('.mb-dock');
    await expect(page.getByRole('tab')).toHaveText(['Content', 'Rows', 'Layers', 'Body']);
    const open = (await dock.boundingBox())!.width;
    // A selected block's settings replace the tabs, at the same width.
    await page.locator('.mb-canvas .mb-block', { hasText: 'Your quote is ready' }).first().click();
    await expect(page.locator('.mb-inspector-head')).toContainText('Heading');
    await expect(page.locator('.mb-rail')).toBeHidden();
    expect((await dock.boundingBox())!.width).toBe(open);
    await dock.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.locator('.mb-palette-item').first()).toBeVisible();
    // Folded away, only the rail is left; a tab brings the panel back.
    const canvas = (await page.locator('.mb-canvas').boundingBox())!.width;
    await page.getByRole('button', { name: 'Hide panel' }).click();
    await expect(page.locator('.mb-palette-item').first()).toBeHidden();
    expect((await page.locator('.mb-canvas').boundingBox())!.width).toBeGreaterThan(canvas + 200);
    await page.getByRole('tab', { name: 'Rows' }).click();
    await expect(page.getByRole('button', { name: '2 columns' }).first()).toBeVisible();
  });
  test('a tool panel gives way to the settings of a clicked block', async ({ page }) => {
    await openEditor(page);
    await page.getByRole('button', { name: /^Check/ }).click();
    await expect(page.locator('.mb-quality')).toBeVisible();
    await page.locator('.mb-canvas .mb-block', { hasText: 'Your quote is ready' }).first().click();
    await expect(page.locator('.mb-quality')).toBeHidden();
    await expect(page.locator('.mb-inspector-head')).toContainText('Heading');
  });
  test('on a tablet the open panel lies over the email without squeezing it', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await openEditor(page);
    const width = async () => (await page.locator('.mb-email').boundingBox())!.width;
    const before = await width();
    expect(before).toBe(600);
    await page.getByRole('button', { name: 'Hide panel' }).click();
    expect(await width()).toBe(before);
  });
  test('new blocks land above the footer', async ({ page }) => {
    await openEditor(page);
    await page.locator('.mb-palette-item', { hasText: /^\s*Divider/ }).first().focus();
    await page.keyboard.press('Enter');
    const rows = page.locator('.mb-canvas .mb-row');
    const labels = await rows.evaluateAll((els) => els.map((r) => r.getAttribute('aria-label') ?? ''));
    const added = await rows.evaluateAll((els) => els.findIndex((r) => r.querySelector('.mb-block[aria-label^="Divider"]')));
    const footer = labels.findIndex((l) => /footer/i.test(l));
    if (footer >= 0) expect(added).toBeLessThan(footer);
  });
  test('the canvas is one tab stop; arrows move between blocks and Esc goes up a level', async ({ page }) => {
    await openEditor(page);
    const stops = await page.locator('.mb-canvas .mb-block[tabindex="0"]').count();
    expect(stops).toBe(1);
    await page.locator('.mb-canvas .mb-block[tabindex="0"]').focus();
    const first = await page.evaluate(() => document.activeElement?.getAttribute('data-block-id'));
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-block-id'))).not.toBe(first);
    await expect(page.locator('.mb-canvas .mb-block[tabindex="0"]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.mb-inspector-head').first()).toContainText(/^(Row|Column)/);
  });

  test('email colours live in one section and show what comes from the theme', async ({ page }) => {
    await openEditor(page);
    await selectBody(page);
    await expect(page.locator('.mb-inspector [data-mb-section="Theme"]')).toHaveCount(0);
    const sec = await openSection(page, 'Colours');
    await expect(sec.locator('[data-mb-field="Theme"] select')).toBeVisible();
    const text = sec.locator('[data-mb-field="Text"]');
    await expect(text).toContainText('From the theme');
    await text.locator('input.mb-input').fill('#aa0000');
    await expect(text).toContainText('Changed for this email');
    await expect(page.locator('.mb-canvas .mb-block', { hasText: 'Hi there' }).locator('p').first()).toHaveCSS('color', 'rgb(170, 0, 0)');
    await text.getByRole('button', { name: 'Use theme colour' }).click();
    await expect(text).toContainText('From the theme');
  });

  test('a row repeats on its own or with other rows from one control', async ({ page }) => {
    await openEditor(page);
    await page.locator('.mb-canvas .mb-block[tabindex="0"]').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    if (/^Column/.test(await page.locator('.mb-inspector-head').first().innerText())) await page.keyboard.press('Escape');
    await expect(page.locator('.mb-inspector-head').first()).toContainText(/^Row/);
    const sec = await openSection(page, 'Repeat for each…');
    const selected = page.locator('.mb-canvas .mb-row.is-selected');
    const groups = await page.locator('.mb-canvas .mb-group').count();
    await sec.getByRole('radio', { name: 'This row', exact: true }).click();
    await expect(selected.locator('.mb-badge-data')).toContainText('Repeats for each of');
    await sec.getByRole('combobox').first().selectOption({ label: 'Contacts (linked)' });
    await sec.getByRole('radio', { name: 'With other rows', exact: true }).click();
    await expect(selected.locator('.mb-badge-data')).toHaveCount(0);
    await expect(page.locator('.mb-canvas .mb-group-label').first()).toContainText('Repeats for each of Contacts');
    await sec.getByRole('radio', { name: 'Off', exact: true }).click();
    // Its one-row group goes away; the row is plain again.
    await expect(page.locator('.mb-canvas .mb-group')).toHaveCount(groups);
    await expect(selected.locator('.mb-badge-data')).toHaveCount(0);
  });
});
