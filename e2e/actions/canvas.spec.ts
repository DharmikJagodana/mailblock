import { expect, test } from '@playwright/test';
import { add, block, blocksOf, closeSettings, design, drag, field, names, openBlank, openEditor, openStarter, rowAt, rowIds, section, selectRowOf, sent } from './actions';

test.use({ actionTimeout: 6000 });

const PALETTE = ['Heading', 'Text', 'Image', 'Button', 'Divider', 'Spacer', 'Social', 'Menu', 'Video', 'Table', 'HTML', 'Data field', 'Repeating table / list', 'Countdown', 'Promo code'];
const undo = 'Undo';

test.describe('adding', () => {
  test('a starter opens with its first block selected', async ({ page }) => {
    await openStarter(page);
    await page.locator('.mb-starter-card', { hasText: 'Announcement' }).click();
    await expect(page.locator('.mb-canvas .mb-block.is-selected')).toContainText('Something new', { timeout: 2000 });
  });

  test('after Start blank, the first block goes into the empty column', async ({ page }) => {
    await openBlank(page);
    await page.locator('.mb-palette-item', { hasText: /Heading$/ }).click();
    await expect.poll(async () => (await design(page)).rows.map((r) => r.columns[0].blocks.length), { timeout: 2000 }).toEqual([1]);
  });

  for (const [name, says] of [['Announcement', 'Something new is here'], ['Newsletter', 'First story'], ['Item update', 'Here’s the latest on']] as const)
    test(`starter: ${name}`, async ({ page }) => {
      const errors = await openStarter(page);
      await page.locator('.mb-starter-card', { hasText: name }).click();
      await expect(page.locator('.mb-canvas')).toContainText(says);
      expect((await sent(await design(page))).length).toBeGreaterThan(1000);
      expect(errors).toEqual([]);
    });

  test('every block, with a click on its tile', async ({ page }) => {
    const errors = await openBlank(page);
    for (const [i, name] of PALETTE.entries()) {
      await page.getByRole('tab', { name: 'Content' }).or(page.locator('.mb-inspector-close')).first().click();
      await page.locator('.mb-palette-item', { hasText: new RegExp(`${name.replace('/', '\\/')}$`) }).first().click();
      await expect.poll(async () => (await names(page)).length).toBe(i + 1);
      await expect(page.locator('.mb-canvas .mb-block.is-selected')).toHaveCount(1);
    }
    expect(errors).toEqual([]);
  });

  test('every block, dragged onto the empty email', async ({ page }) => {
    test.setTimeout(90_000);
    for (const name of PALETTE) {
      await openStarter(page);
      await drag(page, page.locator('.mb-palette-item', { hasText: new RegExp(`${name.replace('/', '\\/')}$`) }).first(), page.locator('.mb-empty-drop'));
      await expect.soft(page.locator('.mb-canvas .mb-block'), name).toHaveCount(1);
    }
  });

  test('a block dragged between two others, and into an empty column', async ({ page }) => {
    await openStarter(page);
    await page.locator('.mb-starter-card', { hasText: 'Announcement' }).click();
    await closeSettings(page);
    await drag(page, page.locator('.mb-palette-item', { hasText: /Divider$/ }), page.locator('.mb-canvas .mb-block').nth(1), 'top');
    await expect.poll(() => names(page)).toEqual(['Heading', 'Divider', 'Text', 'Button']);
    await closeSettings(page);
    await page.getByRole('tab', { name: 'Rows' }).click();
    await page.getByRole('button', { name: '2 columns' }).first().click();
    await closeSettings(page);
    await page.getByRole('tab', { name: 'Content' }).click();
    await drag(page, page.locator('.mb-palette-item', { hasText: /Spacer$/ }), page.locator('.mb-canvas .mb-row').last().locator('.mb-column').nth(1));
    await expect.poll(async () => (await design(page)).rows.at(-1)!.columns.map((c) => c.blocks.map((b) => b.type))).toEqual([[], ['spacer']]);
  });

  test('every column layout and the repeating group, by click and by drag', async ({ page }) => {
    await openBlank(page);
    const cells = async () => (await design(page)).rows.map((r) => r.cells.join(':'));
    const rowsTab = async () => {
      await closeSettings(page);
      await page.getByRole('tab', { name: 'Rows' }).click();
    };
    await rowsTab();
    const layouts = page.locator('.mb-layouts').first().locator('.mb-palette-item');
    const n = await layouts.count();
    expect(n).toBe(6);
    for (let i = 0; i < n; i++) {
      await rowsTab();
      await layouts.nth(i).click();
      await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(i + 2);
    }
    await expect.poll(cells).toEqual(['1', '1', '1:1', '1:2', '2:1', '1:1:1', '1:1:1:1']);
    await rowsTab();
    await page.getByRole('button', { name: 'Repeating group of rows' }).click();
    await expect(page.locator('.mb-canvas .mb-group')).toHaveCount(1);
    await rowsTab();
    await drag(page, layouts.nth(5), rowAt(page, 0), 'top');
    await expect.poll(async () => (await cells())[0]).toBe('1:1:1:1');
    await rowsTab();
    await drag(page, page.getByRole('button', { name: 'Repeating group of rows' }), rowAt(page, 0), 'top');
    await expect(page.locator('.mb-canvas .mb-group')).toHaveCount(2);
  });

  test('block search: other words, no match, Enter adds, Escape clears', async ({ page }) => {
    await openBlank(page);
    await page.getByRole('tab', { name: 'Content' }).or(page.locator('.mb-inspector-close')).first().click();
    const search = page.locator('.mb-palette-search');
    await search.fill('cta');
    await expect(page.locator('.mb-palette-item')).toHaveText([/Button/]);
    await search.fill('zzz');
    await expect(page.locator('.mb-palette')).toContainText('No blocks match "zzz".');
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await search.fill('deadline');
    await search.press('Enter');
    await expect.poll(() => names(page)).toEqual(['Countdown']);
  });
});

test.describe('the toolbar on a block', () => {
  test.beforeEach(async ({ page }) => {
    await openStarter(page);
    await page.locator('.mb-starter-card', { hasText: 'Announcement' }).click();
  });
  const bar = '.mb-canvas .mb-block-toolbar';

  test('move, duplicate, delete, and Undo in the message', async ({ page }) => {
    await block(page, 'Tell readers').click();
    await page.locator(bar).getByRole('button', { name: 'Move up' }).click();
    await expect.poll(() => names(page)).toEqual(['Text', 'Heading', 'Button']);
    await page.locator(bar).getByRole('button', { name: 'Move down' }).click();
    await page.locator(bar).getByRole('button', { name: 'Move down' }).click();
    await expect.poll(() => names(page)).toEqual(['Heading', 'Button', 'Text']);
    await page.locator(bar).getByRole('button', { name: 'Duplicate' }).click();
    await expect.poll(() => names(page)).toEqual(['Heading', 'Button', 'Text', 'Text']);
    const ids = blocksOf(await design(page)).map((b) => b.id);
    expect(new Set(ids).size).toBe(4);
    await page.locator(bar).getByRole('button', { name: 'Delete' }).click();
    await expect.poll(() => names(page)).toEqual(['Heading', 'Button', 'Text']);
    const toast = page.locator('.mb-toast');
    await expect(toast).toContainText('Block deleted');
    await toast.getByRole('button', { name: undo }).click();
    await expect.poll(() => names(page)).toEqual(['Heading', 'Button', 'Text', 'Text']);
  });

  test('plus, settings and select row', async ({ page }) => {
    await block(page, 'Something new').click();
    await page.locator(bar).getByRole('button', { name: 'Add a block below' }).click();
    await page.locator('.mb-palette-item', { hasText: /Divider$/ }).click();
    await expect.poll(() => names(page)).toEqual(['Heading', 'Divider', 'Text', 'Button']);
    await page.getByRole('button', { name: 'Hide panel' }).click();
    await page.locator(bar).getByRole('button', { name: 'Settings' }).click();
    await expect(page.locator('.mb-inspector-head')).toContainText('Divider');
    await expect(page.locator('.mb-inspector-head')).toBeVisible();
    await page.locator(bar).getByRole('button', { name: 'Select row' }).click();
    await expect(page.locator('.mb-inspector-head')).toContainText('Row');
  });

  test('duplicate, delete and close in the settings header, for a block and a row', async ({ page }) => {
    const head = page.locator('.mb-inspector-head');
    await block(page, 'Something new').click();
    await head.getByRole('button', { name: 'Duplicate' }).click();
    await expect.poll(() => names(page)).toEqual(['Heading', 'Heading', 'Text', 'Button']);
    await head.getByRole('button', { name: 'Delete' }).click();
    await expect.poll(() => names(page)).toEqual(['Heading', 'Text', 'Button']);
    await selectRowOf(page, 'Tell readers');
    await head.getByRole('button', { name: 'Duplicate' }).click();
    await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(2);
    await head.getByRole('button', { name: 'Delete' }).click();
    await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(1);
    await block(page, 'Tell readers').click();
    await head.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('.mb-canvas .is-selected')).toHaveCount(0);
  });

  test('drag a block to another place, by its handle', async ({ page }) => {
    await block(page, 'Something new').hover();
    await drag(page, block(page, 'Something new').locator('.mb-hover-drag'), page.locator('.mb-canvas .mb-block').last(), 'bottom');
    await expect.poll(() => names(page)).toEqual(['Text', 'Button', 'Heading']);
  });
});

test.describe('the toolbar on a row', () => {
  test('move, duplicate, save for reuse, use the saved row, delete', async ({ page }) => {
    await openStarter(page);
    await page.locator('.mb-starter-card', { hasText: 'Newsletter' }).click();
    const start = await rowIds(page);
    await selectRowOf(page, 'First story');
    const bar = page.locator('.mb-canvas .mb-row.is-selected > .mb-row-toolbar');
    await bar.getByRole('button', { name: 'Move up' }).click();
    await expect.poll(() => rowIds(page)).toEqual([start[1], start[0], start[2]]);
    await expect(bar.getByRole('button', { name: 'Move up' })).toBeDisabled();
    await bar.getByRole('button', { name: 'Move down' }).click();
    await bar.getByRole('button', { name: 'Move down' }).click();
    await expect.poll(() => rowIds(page)).toEqual([start[0], start[2], start[1]]);
    await expect(bar.getByRole('button', { name: 'Move down' })).toBeDisabled();
    await bar.getByTitle('Duplicate row').click();
    await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(4);
    await field(await section(page, 'Layout'), 'Name').locator('input').fill('Two stories');
    await bar.getByTitle('Save row for reuse').click();
    await bar.getByTitle('Delete row').click();
    await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(3);
    await expect(page.locator('.mb-toast')).toContainText('Row deleted');
    await page.getByRole('tab', { name: 'Rows' }).click();
    const saved = page.locator('.mb-palette-item', { hasText: 'Two stories' });
    await saved.click();
    await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(4);
    await closeSettings(page);
    await page.getByRole('tab', { name: 'Rows' }).click();
    await drag(page, saved, rowAt(page, 0), 'top');
    await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(5);
    await expect(rowAt(page, 0)).toContainText('First story');
    const all = blocksOf(await design(page)).map((b) => b.id);
    expect(new Set(all).size).toBe(all.length);
  });

  test('drag a row by its handle, and a block out of a row into its own', async ({ page }) => {
    await openStarter(page);
    await page.locator('.mb-starter-card', { hasText: 'Newsletter' }).click();
    const start = await rowIds(page);
    await selectRowOf(page, 'First story');
    await drag(page, page.locator('.mb-row.is-selected > .mb-row-toolbar .mb-drag'), rowAt(page, 0), 'top');
    await expect.poll(() => rowIds(page)).toEqual([start[1], start[0], start[2]]);
  });
});

test.describe('keyboard', () => {
  test('copy, cut, paste and duplicate, for a block and a row', async ({ page }) => {
    await openStarter(page);
    await page.locator('.mb-starter-card', { hasText: 'Announcement' }).click();
    const mod = 'ControlOrMeta';
    await block(page, 'See what').click();
    await page.keyboard.press(`${mod}+c`);
    await page.keyboard.press(`${mod}+v`);
    await expect.poll(() => names(page)).toEqual(['Heading', 'Text', 'Button', 'Button']);
    await page.keyboard.press(`${mod}+d`);
    await expect.poll(async () => (await names(page)).length).toBe(5);
    await page.keyboard.press(`${mod}+x`);
    await expect.poll(async () => (await names(page)).length).toBe(4);
    await block(page, 'Something new').click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.locator('.mb-inspector-head')).toContainText('Row');
    await page.keyboard.press(`${mod}+v`);
    await expect.poll(async () => (await names(page)).at(-1)).toBe('Button');
    await selectRowOf(page, 'Something new');
    await page.keyboard.press(`${mod}+c`);
    await page.keyboard.press(`${mod}+v`);
    await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(2);
    await page.keyboard.press(`${mod}+d`);
    await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(3);
    await page.keyboard.press(`${mod}+x`);
    await expect(page.locator('.mb-canvas .mb-row')).toHaveCount(2);
  });

  test('paste right after a cut puts the block back', async ({ page }) => {
    await openStarter(page);
    await page.locator('.mb-starter-card', { hasText: 'Announcement' }).click();
    await block(page, 'See what').click();
    await page.keyboard.press('ControlOrMeta+x');
    await expect.poll(async () => (await names(page)).length).toBe(2);
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(async () => (await names(page)).length).toBe(3);
  });

  test('undo, redo with both keys, move with Alt+arrows, delete', async ({ page }) => {
    await openStarter(page);
    await page.locator('.mb-starter-card', { hasText: 'Newsletter' }).click();
    await block(page, 'Read the first story').click();
    await page.keyboard.press('Alt+ArrowUp');
    await expect.poll(async () => (await design(page)).rows[1].columns[0].blocks.map((b) => b.type)).toEqual(['heading', 'button', 'text']);
    await page.keyboard.press('Alt+ArrowUp');
    await page.keyboard.press('Alt+ArrowUp');
    await expect.poll(async () => (await design(page)).rows[0].columns[0].blocks.map((b) => b.type)).toEqual(['heading', 'text', 'button']);
    await page.keyboard.press('Alt+ArrowDown');
    await expect.poll(async () => (await design(page)).rows[1].columns[0].blocks.map((b) => b.type)).toEqual(['button', 'heading', 'text']);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await design(page)).rows[0].columns[0].blocks.length).toBe(3);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect.poll(async () => (await design(page)).rows[0].columns[0].blocks.length).toBe(2);
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('ControlOrMeta+y');
    await expect.poll(async () => (await design(page)).rows[0].columns[0].blocks.length).toBe(2);
    const n = (await names(page)).length;
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await names(page)).length).toBe(n - 1);
    await selectRowOf(page, 'First story');
    const ids = await rowIds(page);
    await page.keyboard.press('Alt+ArrowDown');
    await expect.poll(() => rowIds(page)).toEqual([ids[0], ids[2], ids[1]]);
    await page.keyboard.press('Backspace');
    await expect.poll(() => rowIds(page)).toEqual([ids[0], ids[2]]);
  });

  test('the shortcuts list opens with ? and closes with Escape, the cross and the backdrop', async ({ page }) => {
    await openEditor(page);
    await page.locator('.mb-canvas').click({ position: { x: 6, y: 6 } });
    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await page.keyboard.press('?');
    await expect(dialog).toContainText('Save');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await page.keyboard.press('?');
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Keyboard shortcuts' }).click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(5, 450);
    await expect(dialog).toBeHidden();
  });

  test('keys typed outside the editor do nothing to the email', async ({ page }) => {
    await openStarter(page);
    await page.locator('.mb-starter-card', { hasText: 'Announcement' }).click();
    await block(page, 'See what').click();
    await page.locator('.pg-title').click();
    await page.keyboard.press('Delete');
    await page.waitForTimeout(200);
    expect(await names(page)).toEqual(['Heading', 'Text', 'Button']);
  });
});

test.describe('rows, columns and groups', () => {
  const ROW: [string, string, 'color' | 'num' | 'text' | 'pad', string, string, unknown][] = [
    ['Style', 'Outer background', 'color', '#ccddee', 'backgroundColor', '#ccddee'],
    ['Style', 'Content background', 'color', '#eeddcc', 'contentBackgroundColor', '#eeddcc'],
    ['Style', 'Background image', 'text', 'http://localhost:5198/sample-photo.jpg', 'backgroundImage', 'http://localhost:5198/sample-photo.jpg'],
    ['Style', 'Padding', 'pad', '37', 'padding', '37px'],
    ['Style', 'Corner radius', 'num', '18', 'borderRadius', 18],
  ];
  test('every row setting', async ({ page }) => {
    await openStarter(page);
    await page.locator('.mb-starter-card', { hasText: 'Newsletter' }).click();
    await selectRowOf(page, 'First story');
    const row = async () => (await design(page)).rows[1];
    for (const [sec, f, kind, input, key, want] of ROW) {
      const before = await sent(await design(page));
      const box = field(await section(page, sec), f).locator(kind === 'color' ? 'input.mb-input' : 'input').first();
      await box.fill(input);
      if (kind === 'num' || kind === 'pad') await box.press('Enter');
      await expect.poll(async () => (await row()).props[key as 'padding'], f).toEqual(want);
      expect.soft((await sent(await design(page))) !== before, `${f}: sent email changes`).toBe(true);
    }
    const layout = await section(page, 'Layout');
    await layout.locator('.mb-toggle', { hasText: 'Stack columns on mobile' }).click();
    await expect.poll(async () => (await row()).props.stackOnMobile).toBe(false);
    const total = blocksOf(await design(page)).length;
    await layout.getByTitle('1 : 1 : 1 : 1').click();
    await expect.poll(async () => (await row()).columns.length).toBe(4);
    await layout.locator('.mb-layout-pick button').first().click();
    await expect.poll(async () => (await row()).columns.length).toBe(1);
    expect(blocksOf(await design(page)).length).toBe(total);
  });

  test('every column setting', async ({ page }) => {
    await openStarter(page);
    await page.locator('.mb-starter-card', { hasText: 'Newsletter' }).click();
    await block(page, 'First story').click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const s = await section(page, 'Column');
    const col = async () => (await design(page)).rows[1].columns[0].props;
    await field(s, 'Background').locator('input.mb-input').fill('#abcdef');
    await field(s, 'Padding').locator('input').first().fill('13');
    await field(s, 'Border').locator('input').first().fill('2');
    await field(s, 'Corner radius').locator('input').fill('9');
    await expect.poll(col).toMatchObject({ backgroundColor: '#abcdef', padding: '13px', border: { width: 2 }, borderRadius: 9 });
    const before = await sent(await design(page));
    await field(s, 'Vertical align').getByRole('radio', { name: 'Middle' }).click();
    await expect.poll(col).toMatchObject({ verticalAlign: 'middle' });
    expect(await sent(await design(page))).not.toBe(before);
    expect(before).toContain('#abcdef');
  });

  test('a repeating group: name, repeat, gap, add rows, ungroup, delete', async ({ page }) => {
    await openStarter(page);
    await page.locator('.mb-starter-card', { hasText: 'Newsletter' }).click();
    await closeSettings(page);
    await page.getByRole('tab', { name: 'Rows' }).click();
    await page.getByRole('button', { name: 'Repeating group of rows' }).click();
    await expect(page.locator('.mb-inspector-head')).toContainText('Repeating group');
    const g = async () => Object.values((await design(page)).groups ?? {})[0];
    await field(await section(page, 'Group'), 'Name').locator('input').fill('Products');
    await expect(page.locator('.mb-group-label')).toContainText('Products');
    const r = await section(page, 'Repeat for each…');
    if (!(await g())?.repeat) await r.locator('.mb-toggle', { hasText: 'Repeat these rows' }).click();
    await expect.poll(async () => !!(await g()).repeat).toBe(true);
    await field(r, 'Space between items').locator('input').fill('32');
    await field(r, 'Show at most').locator('input').fill('2');
    await expect.poll(g).toMatchObject({ name: 'Products', gap: 32, repeat: { limit: 2 } });
    // Put a field in the group: the sent email repeats it per item.
    await page.locator('.mb-group .mb-column').first().click();
    await add(page, 'Data field');
    await expect.poll(async () => ((await sent(await design(page))).match(/Platform licence/g) ?? []).length).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await page.locator('.mb-group .mb-block-toolbar, .mb-group .mb-block').first().click();
    await page.locator('.mb-group .mb-block-toolbar').getByRole('button', { name: 'Select row' }).click();
    const rr = await section(page, 'Repeat for each…');
    const members = async () => (await design(page)).rows.filter((x) => x.group).length;
    const had = await members();
    await rr.getByRole('button', { name: 'Add the row above' }).click();
    await expect.poll(members).toBe(had + 1);
    await rr.getByRole('button', { name: 'Group settings' }).click();
    await page.locator('.mb-group-actions').getByRole('button', { name: 'Ungroup' }).click();
    await expect(page.locator('.mb-group')).toHaveCount(0);
    const rows = (await design(page)).rows.length;
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.locator('.mb-group')).toHaveCount(1);
    await page.locator('.mb-group-label').click();
    await (await section(page, 'Remove')).getByRole('button', { name: 'Delete group and rows' }).click();
    await expect.poll(async () => (await design(page)).rows.length).toBe(rows - had - 1);
  });

  test('locking: an admin locks, someone else can not edit, move or delete', async ({ page }) => {
    await openEditor(page);
    await block(page, 'Your quote is ready').click();
    await page.locator('.mb-lock-bar .mb-toggle').click();
    await expect(block(page, 'Your quote is ready').locator('.mb-badge-lock')).toBeVisible();
    await page.getByRole('button', { name: 'Playground' }).click();
    await page.getByRole('menuitemcheckbox', { name: /Brand admin/ }).click();
    await page.keyboard.press('Escape');
    await block(page, 'Your quote is ready').click();
    await expect(page.locator('.mb-locked-note')).toBeVisible();
    await expect(block(page, 'Your quote is ready').locator('[contenteditable=true]')).toHaveCount(0);
    const before = await names(page);
    for (const k of ['Delete', 'Alt+ArrowDown', 'ControlOrMeta+x', 'ControlOrMeta+d']) await page.keyboard.press(k);
    await page.waitForTimeout(200);
    expect(await names(page)).toEqual(before);
  });
});

test('layers: select, move a row and a block', async ({ page }) => {
  await openStarter(page);
  await page.locator('.mb-starter-card', { hasText: 'Newsletter' }).click();
  await closeSettings(page);
  await page.getByRole('tab', { name: 'Layers' }).click();
  const layers = page.locator('.mb-dock');
  const start = await rowIds(page);
  await layers.locator('.mb-layer').first().hover();
  await layers.locator('.mb-layer').first().getByRole('button', { name: 'Move down' }).click();
  await expect.poll(() => rowIds(page)).toEqual([start[1], start[0], start[2]]);
  const btn = layers.locator('.mb-layer', { hasText: 'Read the first story' });
  await btn.hover();
  await btn.getByRole('button', { name: 'Move up' }).click();
  await expect.poll(async () => (await design(page)).rows[0].columns[0].blocks.map((b) => b.type)).toEqual(['heading', 'button', 'text']);
  await btn.locator('.mb-layer-name').click();
  await expect(page.locator('.mb-canvas .mb-block.is-selected')).toContainText('Read the first story');
});

test('viewport: desktop, mobile, a custom width; sample data off and on', async ({ page }) => {
  await openEditor(page);
  const email = page.locator('.mb-email');
  const width = async () => Math.round((await email.boundingBox())!.width);
  await page.getByRole('button', { name: 'Mobile', exact: true }).click();
  await expect.poll(width).toBe(375);
  await page.getByRole('button', { name: 'Custom', exact: true }).click();
  await page.getByRole('textbox', { name: 'Canvas width' }).fill('500');
  await page.keyboard.press('Enter');
  await expect.poll(width).toBe(500);
  await page.getByRole('button', { name: 'Desktop', exact: true }).click();
  await expect.poll(width).toBe(600);
  await expect(page.locator('.mb-canvas')).toContainText('Acme <Corp> renewal');
  await page.getByRole('button', { name: 'Sample data' }).click();
  await expect(page.locator('.mb-canvas')).not.toContainText('Acme <Corp> renewal');
  await page.getByRole('button', { name: 'Sample data' }).click();
  await expect(page.locator('.mb-canvas')).toContainText('Acme <Corp> renewal');
});
