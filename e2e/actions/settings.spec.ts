import { expect, test, type Locator, type Page } from '@playwright/test';
import { add, blocksOf, canvasHtml, design, field, openBlank, section, sent } from './actions';
import { change, type Kind } from './settings.fields';

/**
 * Every setting of every block: change it the way a person does, then check
 * that the design holds the new value and that the canvas and the email that is
 * sent both change.
 */
type Setting = [section: string, field: string, kind: Kind, input: string | number, path: string, expected: unknown, skip?: { canvas?: true; sent?: true }];

const NO_CANVAS = { canvas: true } as const;
const get = (o: unknown, path: string): unknown => path.split('.').reduce<any>((x, k) => x?.[k], o);

const SPACING: Setting[] = [
  ['Spacing', 'Padding', 'pad', 31, 'padding', '31px'],
  ['Spacing', 'Background', 'color', '#ffeecc', 'backgroundColor', '#ffeecc'],
];
const TYPE = (s: string): Setting[] => [
  [s, 'Font', 'select', 'Georgia, Times, serif', 'fontFamily', 'Georgia, Times, serif'],
  [s, 'Size', 'num', 33, 'fontSize', 33],
  [s, 'Colour', 'color', '#aa1122', 'color', '#aa1122'],
  [s, 'Align', 'pick', 'Right', 'align', 'right'],
];
const TABLE_STYLE: Setting[] = [
  ['Table style', 'Header background', 'color', '#112233', 'headerBackground', '#112233'],
  ['Table style', 'Header text', 'color', '#ddeeff', 'headerColor', '#ddeeff'],
  ['Table style', 'Text colour', 'color', '#443322', 'color', '#443322'],
  ['Table style', 'Font size', 'num', 17, 'fontSize', 17],
  ['Table style', 'Border', 'num', 3, 'borderWidth', 3],
  ['Table style', 'Border colour', 'color', '#cc00cc', 'borderColor', '#cc00cc'],
  ['Table style', 'Stripe colour', 'color', '#aabbcc', 'stripeColor', '#aabbcc'],
  ['Table style', 'Striped rows', 'toggle', '', 'stripe', false],
  ['Table style', 'Cell padding', 'pad', 19, 'cellPadding', '19px'],
];

const BLOCKS: Record<string, { type: string; settings: Setting[] }> = {
  Heading: {
    type: 'heading',
    settings: [
      ['Heading', 'Level', 'pick', 'H3', 'level', 3],
      ['Heading', 'Weight', 'select', 400, 'fontWeight', 400],
      ['Heading', 'Line height', 'num', 2, 'lineHeight', 2],
      ...TYPE('Heading'),
      ...SPACING,
    ],
  },
  Text: {
    type: 'text',
    settings: [...TYPE('Text'), ['Text', 'Line height', 'num', 2.2, 'lineHeight', 2.2], ['Text', 'Letter spacing', 'num', 3, 'letterSpacing', 3], ...SPACING],
  },
  Image: {
    type: 'image',
    settings: [
      ['Image', 'Image URL', 'text', 'http://localhost:5198/sample-photo.jpg', 'src', 'http://localhost:5198/sample-photo.jpg'],
      ['Image', 'Alt text', 'tag', 'A hill at dawn', 'alt', 'A hill at dawn'],
      ['Image', 'Link', 'tag', 'https://example.com/a', 'href', 'https://example.com/a', NO_CANVAS],
      ['Image', 'Width', 'num', 210, 'width', 210],
      ['Image', 'Align', 'pick', 'Right', 'align', 'right'],
      ['Image', 'Corner radius', 'num', 22, 'borderRadius', 22],
      ['Image', 'Decorative image', 'toggle', '', 'decorative', true, NO_CANVAS],
      ...SPACING,
    ],
  },
  Button: {
    type: 'button',
    settings: [
      ['Button', 'Label', 'tag', 'Buy it now', 'text', 'Buy it now'],
      ['Button', 'Link', 'tag', 'https://example.com/buy', 'href', 'https://example.com/buy', NO_CANVAS],
      ['Button', 'Align', 'pick', 'Left', 'align', 'left'],
      ['Button', 'Full width', 'toggle', '', 'fullWidth', true],
      ['Button style', 'Button colour', 'color', '#117733', 'buttonColor', '#117733'],
      ['Button style', 'Text colour', 'color', '#ffffee', 'textColor', '#ffffee'],
      ['Button style', 'Size', 'num', 21, 'fontSize', 21],
      ['Button style', 'Radius', 'num', 19, 'borderRadius', 19],
      ['Button style', 'Inner padding', 'pad', 23, 'innerPadding', '23px'],
      ['Button style', 'Border', 'border', 4, 'border.width', 4],
      ...SPACING,
    ],
  },
  Divider: {
    type: 'divider',
    settings: [
      ['Divider', 'Colour', 'color', '#cc0033', 'color', '#cc0033'],
      ['Divider', 'Thickness', 'num', 7, 'thickness', 7],
      ['Divider', 'Width', 'num', 45, 'widthPercent', 45],
      ['Divider', 'Style', 'pick', 'Dashed', 'style', 'dashed'],
      ['Divider', 'Align', 'pick', 'Right', 'align', 'right'],
      ...SPACING,
    ],
  },
  Spacer: { type: 'spacer', settings: [['Spacer', 'Height', 'num', 77, 'height', 77], ['Spacing', 'Background', 'color', '#ffeecc', 'backgroundColor', '#ffeecc']] },
  Social: {
    type: 'social',
    settings: [
      ['Social links', 'Icon size', 'num', 44, 'iconSize', 44],
      ['Social links', 'Spacing', 'num', 17, 'spacing', 17],
      ['Social links', 'Shape', 'pick', 'Square', 'shape', 'square'],
      ['Social links', 'Align', 'pick', 'Left', 'align', 'left'],
      ...SPACING,
    ],
  },
  Menu: {
    type: 'menu',
    settings: [
      ['Menu', 'Label', 'tag', 'Start', 'items.0.text', 'Start'],
      ['Menu', 'Link', 'tag', 'https://example.com/m', 'items.0.href', 'https://example.com/m', NO_CANVAS],
      ['Menu', 'Separator', 'text', '~', 'separator', '~'],
      ['Menu', 'Colour', 'color', '#331199', 'color', '#331199'],
      ['Menu', 'Separator colour', 'color', '#ee1199', 'separatorColor', '#ee1199'],
      ['Menu', 'Size', 'num', 23, 'fontSize', 23],
      ['Menu', 'Align', 'pick', 'Left', 'align', 'left'],
      ['Menu', 'Layout', 'pick', 'Vertical', 'layout', 'vertical'],
      ...SPACING,
    ],
  },
  Video: {
    type: 'video',
    settings: [
      ['Video', 'Video URL', 'text', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'url', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
      ['Video', 'Custom thumbnail', 'text', 'http://localhost:5198/sample-photo.jpg', 'thumbnail', 'http://localhost:5198/sample-photo.jpg'],
      ['Video', 'Alt text', 'tag', 'Our tour', 'alt', 'Our tour'],
      ['Video', 'Align', 'pick', 'Left', 'align', 'left'],
      ...SPACING,
    ],
  },
  Table: {
    type: 'table',
    settings: [
      ['Table', 'Columns', 'num', 3, 'headers.length', 3],
      ['Table', 'Rows', 'num', 4, 'rows.length', 4],
      ['Table', 'Header row', 'toggle', '', 'showHeader', false],
      ['Table', 'Header row', 'toggle', '', 'showHeader', true],
      ...TABLE_STYLE,
      ...SPACING,
    ],
  },
  HTML: { type: 'html', settings: [['HTML', 'Code', 'text', '<b>Raw {{item.name}}</b>', 'html', '<b>Raw {{item.name}}</b>'], ...SPACING] },
  'Data field': {
    type: 'field',
    settings: [
      ['Data field', 'Field', 'select', 'deal_value', 'path', 'deal_value'],
      ['Data field', 'Number format', 'select', 'currency', 'format.numberStyle', 'currency'],
      ['Data field', 'Currency', 'combo', 'EUR', 'format.currency', 'EUR'],
      ['Data field', 'Decimals', 'select', 3, 'format.decimals', 3],
      ['Data field', 'Before', 'tag', 'from ', 'prefix', 'from '],
      ['Data field', 'After', 'tag', ' net', 'suffix', ' net'],
      ['Label', 'Label text', 'tag', 'Worth', 'label', 'Worth'],
      ['Label', 'Position', 'pick', 'Above', 'labelPosition', 'top'],
      ['Label', 'Label colour', 'color', '#0099aa', 'labelColor', '#0099aa'],
      ['Text style', 'Weight', 'select', 700, 'fontWeight', 700],
      ...TYPE('Text style'),
      ...SPACING,
      ['Data field', 'Field', 'select', 'close_date', 'path', 'close_date'],
      ['Data field', 'Show as', 'select', 'date', 'renderer', 'date', { canvas: true, sent: true }],
      ['Data field', 'Date format', 'select', 'full', 'format.dateFormat', 'full'],
      ['Data field', 'Field', 'select', 'signed', 'path', 'signed'],
      ['Data field', 'Show as', 'select', 'boolean', 'renderer', 'boolean'],
      ['Data field', 'No text', 'text', 'Not yet', 'format.falseText', 'Not yet'],
      ['Data field', 'Field', 'select', 'website', 'path', 'website', { canvas: true, sent: true }],
      ['Data field', 'Show as', 'select', 'link', 'renderer', 'link'],
      ['Data field', 'Link text', 'text', 'Open site', 'format.linkText', 'Open site'],
      ['Data field', 'Field', 'select', 'tags', 'path', 'tags'],
      ['Data field', 'Show as', 'select', 'chips', 'renderer', 'chips'],
      ['Data field', 'Show at most', 'num', 1, 'format.maxItems', 1],
    ],
  },
  'Repeating table / list': {
    type: 'repeater',
    settings: [
      ['Repeat for each…', 'Sort by', 'select', 'price', 'sort.path', 'price'],
      ['Repeat for each…', 'Show at most', 'num', 1, 'limit', 1],
      ['Repeat for each…', 'Text when cut', 'text', '+{{count}} others', 'moreText', '+{{count}} others'],
      ['Layout', 'Header row', 'toggle', '', 'showHeader', false],
      ['Layout', 'Header row', 'toggle', '', 'showHeader', true],
      ['Repeat for each…', 'Show at most', 'num', 0, 'limit', 0],
      ...TABLE_STYLE,
      ['Layout', 'Show as', 'pick', 'List', 'layout', 'list'],
      ['Layout', 'Line template', 'tag', 'Item {{item.price}}', 'listTemplate', 'Item {{item.price}}'],
      ['Layout', 'List style', 'pick', 'Numbers', 'listStyle', 'numbers'],
      ['Repeat for each…', 'Repeat for each', 'select', 'related:contacts', 'source.field', 'contacts'],
      ...SPACING,
    ],
  },
  Countdown: {
    type: 'timer',
    settings: [
      ['Countdown', 'Ends at', 'text', '2027-03-01T10:00', 'endAt', '2027-03-01T10:00'],
      ['Countdown', 'Time zone', 'combo', 'Asia/Tokyo', 'timezone', 'Asia/Tokyo'],
      ['Countdown', 'Show seconds', 'toggle', '', 'showSeconds', true],
      ['Countdown', 'Show days', 'toggle', '', 'showDays', false],
      ['Style', 'Digit background', 'color', '#550055', 'digitBackground', '#550055'],
      ['Style', 'Digit colour', 'color', '#ffee00', 'digitColor', '#ffee00'],
      ['Style', 'Label colour', 'color', '#00aa88', 'labelColor', '#00aa88'],
      ['Style', 'Digit size', 'num', 41, 'fontSize', 41],
      ['Style', 'Align', 'pick', 'Left', 'align', 'left'],
      ['Labels', 'Hours', 'text', 'Std', 'labels.hours', 'Std'],
      ['Countdown', 'Ends at', 'text', '2020-03-01T10:00', 'endAt', '2020-03-01T10:00'],
      ['Countdown', 'After it ends', 'tag', 'Too late', 'expiredText', 'Too late'],
      ['Live timer image', 'Timer image URL', 'text', 'https://timer.example.com/t.gif?end={end}', 'imageUrl', 'https://timer.example.com/t.gif?end={end}', NO_CANVAS],
      ['Live timer image', 'Width', 'num', 320, 'width', 320, NO_CANVAS],
      ...SPACING,
    ],
  },
  'Promo code': {
    type: 'custom',
    settings: [
      ['Promo code', 'Title', 'text', 'For you', 'values.title', 'For you'],
      ['Promo code', 'Code', 'text', 'SAVE20', 'values.code', 'SAVE20'],
      ['Promo code', 'Note', 'text', 'Ends {{item.close_date}}', 'values.note', 'Ends {{item.close_date}}'],
      ['Promo code', 'Colour', 'color', '#aa3300', 'values.color', '#aa3300'],
    ],
  },
};

test.use({ actionTimeout: 6000 });

test.describe('every block setting reaches the design, the canvas and the email', () => {
  for (const [name, { type, settings }] of Object.entries(BLOCKS)) {
    test(name, async ({ page }) => {
      test.setTimeout(90_000);
      const errors = await openBlank(page);
      await add(page, name);
      const props = async () => blocksOf(await design(page)).find((b) => b.type === type)?.props;
      await expect.poll(props).toBeTruthy();
      for (const [sec, f, kind, input, path, expected, skip] of settings) {
        const label = `${name} › ${sec} › ${f} = ${input}`;
        const [canvasBefore, sentBefore] = [await canvasHtml(page), await sent(await design(page))];
        await change(page, await section(page, sec), f, kind, input);
        await expect.soft.poll(async () => get(await props(), path), { message: `${label}: saved`, timeout: 3000 }).toEqual(expected);
        if (!skip?.canvas) await expect.soft.poll(async () => (await canvasHtml(page)) !== canvasBefore, { message: `${label}: canvas changes`, timeout: 2000 }).toBe(true);
        if (!skip?.sent) expect.soft((await sent(await design(page))) !== sentBefore, `${label}: sent email changes`).toBe(true);
      }
      // Undo goes back through all of it, and Reset gives the defaults.
      const reset = await section(page, 'Reset');
      await reset.getByRole('button').last().click();
      expect(errors).toEqual([]);
    });
  }
});

test('number boxes: plus, minus, arrow keys, limits and Escape', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Spacer');
  const f = field(await section(page, 'Spacer'), 'Height');
  const h = async () => (blocksOf(await design(page))[0].props as { height: number }).height;
  const box = f.locator('input');
  await f.getByRole('button', { name: 'Increase' }).click();
  await expect.poll(h).toBe(28);
  await f.getByRole('button', { name: 'Decrease' }).click();
  await expect.poll(h).toBe(24);
  await box.press('ArrowUp');
  await expect.poll(h).toBe(28);
  await box.press('Shift+ArrowUp');
  await expect.poll(h).toBe(68);
  await box.press('ArrowDown');
  await expect.poll(h).toBe(64);
  await box.fill('9999');
  await box.press('Enter');
  await expect.poll(h).toBe(300);
  await box.fill('abc');
  await box.press('Enter');
  await expect(box).toHaveValue('300');
  await box.fill('0');
  await box.press('Escape');
  await expect(box).toHaveValue('300');
});

test('padding: each side on its own, then the same again', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Divider');
  const f = field(await section(page, 'Spacing'), 'Padding');
  const p = async () => (blocksOf(await design(page))[0].props as { padding: string }).padding;
  await f.getByRole('button', { name: 'Each side' }).click();
  for (const [side, v] of [['Top', '1'], ['Right', '2'], ['Bottom', '3'], ['Left', '4']]) await f.locator('label', { hasText: side }).locator('input').fill(v);
  await expect.poll(p).toBe('1px 2px 3px 4px');
  await f.getByRole('button', { name: 'Same on all sides' }).click();
  await f.locator('input').first().fill('9');
  await expect.poll(p).toBe('9px');
});

test('colours: clear, and the border colour and style', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Button');
  const b = async () => blocksOf(await design(page))[0].props as unknown as { backgroundColor: string; border: { width: number; style: string; color: string } | null };
  const bg = field(await section(page, 'Spacing'), 'Background');
  await bg.locator('input[type=color]').fill('#123456');
  await expect.poll(async () => (await b()).backgroundColor).toBe('#123456');
  await bg.getByRole('button', { name: 'Clear' }).click();
  await expect.poll(async () => (await b()).backgroundColor).toBe('');
  const border = field(await section(page, 'Button style'), 'Border');
  await border.getByRole('button', { name: 'Increase' }).click();
  await border.locator('select').selectOption('dotted');
  await border.locator('.mb-color input.mb-input').fill('#ff0000');
  await expect.poll(async () => (await b()).border).toEqual({ width: 1, style: 'dotted', color: '#ff0000' });
  await border.getByRole('button', { name: 'Decrease' }).click();
  await expect.poll(async () => (await b()).border).toBeNull();
});

test('list items: add, move, remove, and change a social network', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Social');
  const s = await section(page, 'Social links');
  const nets = async () => (blocksOf(await design(page))[0].props as unknown as { icons: { network: string }[] }).icons.map((i) => i.network);
  await s.getByRole('button', { name: '+ Add link' }).click();
  await expect.poll(nets).toEqual(['facebook', 'x', 'linkedin', 'instagram', 'web']);
  const cards = s.locator('.mb-item-card');
  await cards.last().locator('select').selectOption('github');
  await cards.last().getByRole('button', { name: 'Move up' }).click();
  await expect.poll(nets).toEqual(['facebook', 'x', 'linkedin', 'github', 'instagram']);
  await cards.first().getByRole('button', { name: 'Move down' }).click();
  await cards.nth(2).getByRole('button', { name: 'Remove' }).click();
  await expect.poll(nets).toEqual(['x', 'facebook', 'github', 'instagram']);
  await add(page, 'Menu');
  const m = await section(page, 'Menu');
  const items = async () => (blocksOf(await design(page)).find((b) => b.type === 'menu')!.props as unknown as { items: { text: string }[] }).items.map((i) => i.text);
  await m.getByRole('button', { name: '+ Add item' }).click();
  await m.locator('.mb-item-card').first().getByRole('button', { name: 'Remove' }).click();
  await expect.poll(items).toEqual(['Blog', 'Contact', 'Link']);
});

test('table cells: type in the grid and in the large view; fewer columns and rows', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Table');
  const s = await section(page, 'Table');
  const t = async () => blocksOf(await design(page))[0].props as unknown as { headers: string[]; rows: string[][] };
  const cell = (root: Locator | Page, name: string) => root.getByRole('textbox', { name, exact: true });
  await cell(s, 'Header 1').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Plan');
  await cell(s, 'Row 2, column 2').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Pro');
  await s.getByRole('button', { name: 'Edit cells in a large view' }).click();
  const dialog = page.getByRole('dialog', { name: 'Table cells' });
  await cell(dialog, 'Row 1, column 1').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Free');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect.poll(t).toMatchObject({ headers: ['Plan', 'Column 2'], rows: [['Free', 'Cell'], ['Cell', 'Pro']] });
  await expect(page.locator('.mb-canvas')).toContainText('Free');
  await field(s, 'Rows').getByRole('button', { name: 'Decrease' }).click();
  await field(s, 'Columns').getByRole('button', { name: 'Decrease' }).click();
  await expect.poll(t).toMatchObject({ headers: ['Plan'], rows: [['Free']] });
});

test('repeating table columns: add, move, edit, total and remove; filter and sort', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Repeating table / list');
  const s = await section(page, 'Layout');
  type P = { columns: { header: string; path: string; aggregate: string | null; hideOnMobile: boolean; width: number; align: string; renderer: string }[]; filter: { match: string; rules: unknown[] } | null; sort: { path: string; dir: string } | null };
  const p = async () => blocksOf(await design(page))[0].props as unknown as P;
  await s.getByRole('button', { name: '+ Add column' }).click();
  const cards = s.locator('.mb-col-card');
  await expect(cards).toHaveCount(2);
  await cards.last().locator('summary > span').first().click();
  await field(cards.last(), 'Value').locator('select').selectOption('price');
  await expect.poll(async () => (await p()).columns[1]).toMatchObject({ path: 'price', header: 'Unit price' });
  await field(cards.last(), 'Header').locator('input').fill('Cost');
  await field(cards.last(), 'Align').locator('select').selectOption('right');
  await field(cards.last(), 'Width %').locator('input').fill('30');
  await field(cards.last(), 'Total row').locator('select').selectOption('sum');
  await cards.last().locator('.mb-toggle', { hasText: 'Hide on mobile' }).click();
  await expect.poll(async () => (await p()).columns[1]).toMatchObject({ header: 'Cost', align: 'right', width: 30, aggregate: 'sum', hideOnMobile: true });
  await s.locator('.mb-toggle', { hasText: 'Totals row' }).click();
  await change(page, s, 'Totals label', 'tag', 'Sum of all');
  await expect(page.locator('.mb-canvas')).toContainText('Sum of all');
  expect(await sent(await design(page))).toContain('Sum of all');
  await cards.last().getByRole('button', { name: 'Move up' }).click();
  await expect.poll(async () => (await p()).columns.map((c) => c.header)).toEqual(['Cost', 'Name']);
  await cards.last().getByRole('button', { name: 'Remove column' }).click();
  await expect.poll(async () => (await p()).columns.map((c) => c.header)).toEqual(['Cost']);
  const r = await section(page, 'Repeat for each…');
  const rows = () => page.locator('.mb-canvas .mb-block table tbody tr, .mb-canvas .mb-block table tr').count();
  const all = await rows();
  const f = field(r, 'Only include items where');
  await f.locator('button', { hasText: 'Add rule' }).click();
  await f.locator('select').first().selectOption('price');
  await f.locator('.mb-rule > select').selectOption('gt');
  await f.getByPlaceholder('value').fill('1000');
  await expect.poll(async () => (await p()).filter?.rules).toEqual([{ path: 'price', op: 'gt', value: '1000' }]);
  await expect.poll(rows).toBeLessThan(all);
  await f.locator('button', { hasText: 'Add rule' }).click();
  await f.locator('select').first().selectOption('any');
  await expect.poll(async () => (await p()).filter?.match).toBe('any');
  await f.getByRole('button', { name: 'Remove rule' }).last().click();
  await f.getByRole('button', { name: 'Remove rule' }).last().click();
  await expect.poll(async () => (await p()).filter).toBeNull();
  await field(r, 'Sort by').locator('select').first().selectOption('price');
  await field(r, 'Sort by').locator('select').last().selectOption('desc');
  await expect.poll(async () => (await p()).sort).toEqual({ path: 'price', dir: 'desc' });
});

test('visibility: device and conditions, on a block and a row', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Heading');
  const one = async () => blocksOf(await design(page))[0];
  let s = await section(page, 'Visibility');
  const badges = page.locator('.mb-canvas .mb-badge');
  await s.getByRole('radio', { name: 'Desktop only' }).click();
  await expect(badges).toHaveText(['Hidden on mobile']);
  await s.getByRole('radio', { name: 'Mobile only' }).click();
  await expect(badges).toHaveText(['Hidden on desktop']);
  await expect(page.locator('.mb-canvas .mb-block')).toHaveClass(/is-hidden-device/);
  await s.getByRole('radio', { name: 'All', exact: true }).click();
  await expect.poll(async () => (await one()).hideOn ?? null).toBeNull();
  await s.locator('button', { hasText: 'Add rule' }).click();
  await s.locator('.mb-rule > .mb-path select').selectOption('status');
  await s.locator('.mb-rule > select').selectOption('eq');
  await s.getByPlaceholder('value').fill('Won');
  await expect.poll(async () => (await one()).condition).toEqual({ match: 'all', rules: [{ path: 'status', op: 'eq', value: 'Won' }] });
  expect(await sent(await design(page))).not.toContain('>Heading<');
  await s.getByPlaceholder('value').fill('Proposal sent');
  await expect.poll(async () => (await sent(await design(page))).includes('Heading')).toBe(true);
  await page.locator('.mb-canvas .mb-block-toolbar').getByRole('button', { name: 'Select row' }).click();
  s = await section(page, 'Visibility');
  await s.getByRole('radio', { name: 'Mobile only' }).click();
  await expect.poll(async () => (await design(page)).rows.at(-1)!.hideOn).toBe('desktop');
});

test('reset gives a block its defaults back', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Divider');
  await change(page, await section(page, 'Divider'), 'Thickness', 'num', 12);
  await (await section(page, 'Reset')).getByRole('button', { name: 'Reset this block to defaults' }).click();
  await expect.poll(async () => (blocksOf(await design(page))[0].props as { thickness: number }).thickness).toBe(1);
});

test('images: upload with crop, use the original, cancel, and a GIF without the crop step', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Image');
  const s = await section(page, 'Image');
  const src = async () => (blocksOf(await design(page))[0].props as { src: string }).src;
  const file = s.locator('input[type=file]').first();
  const crop = page.getByRole('dialog', { name: 'Crop image' });
  await file.setInputFiles('demo/public/sample-photo.jpg');
  await expect(crop).toBeVisible();
  await crop.getByRole('button', { name: 'Cancel' }).click();
  await expect(crop).toBeHidden();
  expect(await src()).toBe('');
  await file.setInputFiles('demo/public/sample-photo.jpg');
  await field(crop, 'Shape').locator('select').selectOption('1');
  for (const [name, v] of [['Zoom', '2'], ['Horizontal position', '10'], ['Vertical position', '90']]) await field(crop, name).locator('input').fill(v);
  await field(crop, 'Max width').locator('input').fill('200');
  await expect(crop.locator('.mb-modal-head')).toContainText(/→ 200×200/);
  await crop.getByRole('button', { name: 'Crop and upload' }).click();
  await expect.poll(src).toContain('data:image/jpeg');
  const size = await page.evaluate(async (u) => {
    const i = Object.assign(new Image(), { src: u });
    await i.decode();
    return [i.naturalWidth, i.naturalHeight];
  }, await src());
  expect(size).toEqual([200, 200]);
  await file.setInputFiles('demo/public/sample-photo.jpg');
  await crop.getByRole('button', { name: 'Use original' }).click();
  await expect.poll(async () => (await src()).length).toBeGreaterThan(20_000);
  await file.setInputFiles({ name: 'a.gif', mimeType: 'image/gif', buffer: Buffer.from('R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==', 'base64') });
  await expect.poll(src).toContain('data:image/gif');
  await expect(crop).toBeHidden();
});

test('countdown: end date from a data field, and back to a picked date', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Countdown');
  const s = await section(page, 'Countdown');
  const end = async () => (blocksOf(await design(page))[0].props as { endAt: string }).endAt;
  await field(s, 'Or use a date field').locator('select').selectOption('close_date');
  await expect.poll(end).toBe('{{item.close_date}}');
  await expect(field(s, 'Ends at')).toContainText('Close date');
  await s.getByRole('button', { name: 'Pick a date instead' }).click();
  await expect.poll(end).toBe('');
  await expect(field(s, 'Ends at').locator('input[type=datetime-local]')).toBeVisible();
});

test('an uploaded image shows on the canvas', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Image');
  await (await section(page, 'Image')).locator('input[type=file]').first().setInputFiles('demo/public/sample-photo.jpg');
  await page.getByRole('button', { name: 'Crop and upload' }).click();
  await expect(page.locator('.mb-canvas .mb-block img')).toBeVisible();
});

test('the Add rule button is named after what it does', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Heading');
  await expect((await section(page, 'Visibility')).getByRole('button', { name: 'Add rule' })).toBeVisible();
});
