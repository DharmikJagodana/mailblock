import { expect, test, type Page } from '@playwright/test';
import { selectBody } from '../helpers';
import { add, block, blocksOf, design, field, openBlank, openEditor, section, sent } from './actions';
import { change } from './settings.fields';

test.use({ actionTimeout: 6000 });

const body = async (page: Page) => (await design(page))?.body as never as Record<string, any>;
const get = (o: unknown, path: string): unknown => path.split('.').reduce<any>((x, k) => x?.[k], o);

test('every email setting reaches the design and the email', async ({ page }) => {
  test.setTimeout(90_000);
  await openBlank(page);
  await add(page, 'Text');
  await selectBody(page);
  // Something with a date, so the formats below have something to change.
  await change(page, await section(page, 'Inbox'), 'Preheader', 'tag', 'By {{item.close_date}} for {{item.deal_value | currency}}');
  const S: [string, string, Parameters<typeof change>[3], string | number, string, unknown, boolean?][] = [
    ['Inbox', 'Subject', 'tag', 'News for you', '^meta.subject', 'News for you', true],
    ['General', 'Content width', 'num', 720, 'width', 720],
    ['General', 'Language', 'combo', 'fr', 'lang', 'fr'],
    ['General', 'Text direction', 'pick', 'Right to left', 'direction', 'rtl'],
    ['Dates and numbers', 'Locale', 'combo', 'de-DE', 'formats.locale', 'de-DE', true],
    ['Dates and numbers', 'Time zone', 'combo', 'Asia/Tokyo', 'formats.timezone', 'Asia/Tokyo', true],
    ['Dates and numbers', 'Date format', 'select', 'full', 'formats.dateFormat', 'full'],
    ['Dates and numbers', 'Currency', 'combo', 'EUR', 'formats.currency', 'EUR', true],
    ['Dates and numbers', 'Calendar', 'select', 'buddhist', 'formats.calendar', 'buddhist'],
    ['Dates and numbers', 'Digits', 'select', 'arab', 'formats.numbering', 'arab'],
    ['Colours', 'Background', 'color', '#101010', 'backgroundColor', '#101010'],
    ['Colours', 'Content background', 'color', '#fafafa', 'contentBackgroundColor', '#fafafa'],
    ['Colours', 'Text', 'color', '#202020', 'textColor', '#202020'],
    ['Colours', 'Links', 'color', '#cc0000', 'linkColor', '#cc0000'],
    ['Colours', 'Underline links', 'toggle', '', 'linkUnderline', false],
    ['Typography', 'Font', 'select', 'Georgia, Times, serif', 'fontFamily', 'Georgia, Times, serif'],
    ['Typography', 'Base size', 'num', 18, 'fontSize', 18, true],
    ['Dark mode', 'Use my own dark mode colours', 'toggle', '', 'darkMode.textColor', '#e8e8e8'],
    ['Dark mode', 'Background', 'color', '#010203', 'darkMode.backgroundColor', '#010203'],
    ['Dark mode', 'Content background', 'color', '#040506', 'darkMode.contentBackgroundColor', '#040506'],
    ['Dark mode', 'Text', 'color', '#f1f2f3', 'darkMode.textColor', '#f1f2f3'],
    ['Dark mode', 'Links', 'color', '#99ccff', 'darkMode.linkColor', '#99ccff'],
    ['Custom CSS', 'CSS', 'text', '.x{color:red}', 'customCss', '.x{color:red}'],
  ];
  for (const [sec, f, kind, input, path, want, quiet] of S) {
    const before = await sent(await design(page));
    await change(page, await section(page, sec), f, kind, input);
    await expect.soft.poll(async () => (path[0] === '^' ? get(await design(page), path.slice(1)) : get(await body(page), path)), { message: `${sec} › ${f}`, timeout: 3000 }).toEqual(want);
    if (!quiet) expect.soft((await sent(await design(page))) !== before, `${sec} › ${f}: sent email changes`).toBe(true);
  }
});

test('language, currency and time zone fields: pick from the list with the mouse and the arrow keys', async ({ page }) => {
  await openBlank(page);
  await selectBody(page);
  const lang = field(await section(page, 'General'), 'Language').locator('input');
  await lang.fill('germ');
  await page.getByRole('option', { name: /^German\s*de$/ }).click();
  await expect.poll(async () => (await body(page)).lang).toBe('de');
  const f = await section(page, 'Dates and numbers');
  const tz = field(f, 'Time zone').locator('input');
  await tz.fill('dubai');
  await tz.press('Enter');
  await expect.poll(async () => (await body(page)).formats?.timezone).toBe('Asia/Dubai');
  const cur = field(f, 'Currency').locator('input');
  await cur.click();
  await cur.press('ArrowDown');
  await page.keyboard.press('Escape');
  await cur.fill('dirham');
  await cur.press('ArrowDown');
  await cur.press('Enter');
  await expect.poll(async () => (await body(page)).formats?.currency).toMatch(/AED|MAD/);
  await tz.fill('');
  await tz.press('Enter');
  await expect.poll(async () => (await body(page)).formats?.timezone ?? '').toBe('');
});

test('a custom date pattern', async ({ page }) => {
  await openBlank(page);
  await selectBody(page);
  const f = field(await section(page, 'Dates and numbers'), 'Date format');
  await f.locator('select').selectOption('__custom');
  await f.locator('input').fill('yyyy/MM/dd');
  await expect.poll(async () => (await body(page)).formats?.dateFormat).toBe('yyyy/MM/dd');
  await expect(page.locator('.mb-format-preview')).toContainText(/\d{4}\/\d{2}\/\d{2}/);
});

test('web fonts: add, use, remove', async ({ page }) => {
  await openBlank(page);
  await selectBody(page);
  const s = await section(page, 'Web fonts');
  const btn = s.getByRole('button', { name: 'Add font' });
  await expect(btn).toBeDisabled();
  await field(s, 'Font name').locator('input').fill('Lobster');
  await field(s, 'Stylesheet URL').locator('input').fill('https://fonts.googleapis.com/css2?family=Lobster');
  await btn.click();
  await expect.poll(async () => (await body(page)).webFonts?.length).toBe(1);
  await s.getByRole('button', { name: 'Remove' }).click();
  await expect.poll(async () => (await body(page)).webFonts?.length).toBe(0);
  // A font from the app's list brings its stylesheet along.
  await field(await section(page, 'Typography'), 'Font').locator('select').selectOption({ label: 'Inter (web font)' });
  await expect.poll(async () => (await body(page)).webFonts?.[0]?.name).toBe('Inter');
});

test('merge tag formats: text, number and fallback', async ({ page }) => {
  await openBlank(page);
  await selectBody(page);
  const subject = field(await section(page, 'Inbox'), 'Subject');
  const value = async () => (await design(page)).meta?.subject;
  await subject.getByRole('button', { name: 'Insert merge tag' }).click();
  await page.keyboard.type('value');
  await page.keyboard.press('Enter');
  const panel = page.locator('.mb-tagformat');
  await field(panel, 'Number format').locator('select').selectOption('currency');
  await field(panel, 'Currency').locator('input').fill('EUR');
  await page.keyboard.press('Enter');
  await field(panel, 'Decimals').locator('select').selectOption('2');
  await expect(panel).toContainText('€12,345.68');
  await field(panel, 'If empty, show').locator('input').fill('tbc');
  await panel.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(value).toBe('{{item.deal_value | currency: "EUR", 2 | default: "tbc"}}');
  await subject.locator('.mb-tagchip').click();
  await panel.getByRole('radio', { name: 'Text' }).click();
  await field(panel, 'Letters').locator('select').selectOption('upper');
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(value).toContain('currency');
  await subject.locator('.mb-tagchip').click();
  await panel.getByRole('radio', { name: 'Text' }).click();
  await field(panel, 'Letters').locator('select').selectOption('upper');
  await panel.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(value).toBe('{{item.deal_value | upper | default: "tbc"}}');
});

test('typing {{ suggests tags', async ({ page }) => {
  await openBlank(page);
  await selectBody(page);
  const subject = field(await section(page, 'Inbox'), 'Subject');
  await subject.locator('[contenteditable=true]').click();
  await page.keyboard.type('Hi {{nam');
  await expect(page.locator('.mb-tagpick-item').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await design(page)).meta?.subject).toBe('Hi {{item.name}}');
});

test.describe('theme', () => {
  test('pick a theme and version, no theme, brand colours, convert to tokens', async ({ page }) => {
    await openEditor(page);
    await selectBody(page);
    const s = await section(page, 'Colours');
    const ref = async () => (await design(page))?.theme;
    await field(s, 'Version').locator('select').selectOption('latest');
    await expect.poll(ref).toMatchObject({ themeId: 'acme', version: 'latest' });
    await field(s, 'Theme').locator('select').selectOption('agency-base');
    await expect.poll(ref).toMatchObject({ themeId: 'agency-base' });
    await field(s, 'Primary').locator('input.mb-input').fill('#008800');
    await expect.poll(async () => (await ref())?.overrides?.color?.primary).toBe('#008800');
    await field(s, 'Primary').getByRole('button', { name: 'Use theme colour' }).click();
    await expect.poll(async () => (await ref())?.overrides?.color?.primary).toBeUndefined();
    await s.getByRole('button', { name: 'Convert colours and fonts to theme tokens' }).click();
    await expect(s).toContainText(/now follow the theme|No fixed values match/);
    await field(s, 'Theme').locator('select').selectOption('');
    await expect.poll(async () => (await ref()) ?? null).toBeNull();
  });

  test('variant, surface, a theme colour on a block, and back to the theme style', async ({ page }) => {
    await openEditor(page);
    await block(page, 'Review and sign').click();
    const btn = async () => blocksOf(await design(page)).find((b) => b.type === 'button') as never as { variant?: string; props: Record<string, any> };
    const s = await section(page, 'Theme style');
    const variant = field(s, 'Variant').locator('select');
    const opts = await variant.locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value).filter(Boolean));
    expect(opts.length).toBeGreaterThan(0);
    for (const v of opts) {
      await variant.selectOption(v);
      await expect.poll(async () => (await btn()).variant).toBe(v);
    }
    const style = await section(page, 'Button style');
    await field(style, 'Button colour').locator('.mb-swatch').first().click();
    await expect.poll(async () => (await btn()).props.buttonColor).toMatch(/^\{color\./);
    await field(style, 'Button colour').getByRole('button', { name: 'Use a fixed colour' }).click();
    await expect.poll(async () => (await btn()).props.buttonColor).toMatch(/^#/);
    await s.getByRole('button', { name: 'Use theme style' }).click();
    await page.locator('.mb-block-toolbar').getByRole('button', { name: 'Select row' }).click();
    const surfaces = (await section(page, 'Theme style')).locator('.mb-surface');
    const n = await surfaces.count();
    expect(n).toBeGreaterThan(1);
    await surfaces.nth(1).click();
    await expect.poll(async () => (await design(page)).rows.some((r) => r.surface)).toBe(true);
    await surfaces.first().click();
    await expect.poll(async () => (await design(page)).rows.some((r) => r.surface)).toBe(false);
  });
});

test('base size changes the size of plain text', async ({ page }) => {
  await openBlank(page);
  await add(page, 'Text');
  await selectBody(page);
  await change(page, await section(page, 'Typography'), 'Base size', 'num', 22);
  await expect.poll(async () => (await body(page)).fontSize).toBe(22);
  await expect(page.locator('.mb-canvas .mb-block p')).toHaveCSS('font-size', '22px', { timeout: 2000 });
  expect(await sent(await design(page))).toMatch(/font-size:22px[^>]*>\s*<p/);
  // A new block starts at the email's size too.
  await add(page, 'Button');
  await expect(page.locator('.mb-canvas .mb-block', { hasText: 'Get started' }).getByText('Get started', { exact: true })).toHaveCSS('font-size', '22px');
});

test('a web font added to the email can be picked as its font', async ({ page }) => {
  await openBlank(page);
  await selectBody(page);
  const s = await section(page, 'Web fonts');
  await field(s, 'Font name').locator('input').fill('Lobster');
  await field(s, 'Stylesheet URL').locator('input').fill('https://fonts.googleapis.com/css2?family=Lobster');
  await s.getByRole('button', { name: 'Add font' }).click();
  await expect(field(await section(page, 'Typography'), 'Font').locator('option', { hasText: 'Lobster' })).toHaveCount(1, { timeout: 2000 });
  await field(await section(page, 'Typography'), 'Font').locator('select').selectOption({ label: 'Lobster' });
  await add(page, 'Text');
  await expect.poll(async () => await sent(await design(page))).toContain('family=Lobster');
});
