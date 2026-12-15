import { describe, expect, it } from 'vitest';
import { Liquid } from 'liquidjs';
import Handlebars from 'handlebars';
import { renderEmail } from '../src/render/node';
import { toTemplateData } from '../src/render/template';
import { htmlToText } from '../src/render/text';
import { parseEnd, remaining } from '../src/render/timer';
import { checkDesign, contrastRatio } from '../src/quality';
import { createBlock, createDesign, createRow } from '../src/schema';
import { demoDesign } from '../playground/demo';
import { renderData, dealSchema } from './fixtures/deal';

describe('template export', () => {
  it('Liquid output matches the data render', async () => {
    const tpl = await renderEmail(demoDesign(), { templateLanguage: 'liquid' });
    expect(tpl.errors).toEqual([]);
    expect(tpl.html).toContain('{% for it1 in item.children %}');
    const engine = new Liquid();
    const filled = await engine.parseAndRender(tpl.html, toTemplateData(renderData));
    const text = htmlToText(filled);
    for (const s of ['Platform licence', 'Premium support', 'Sam Buyer (Procurement)', 'Review and sign', '13,000', 'Proposal sent']) expect(text).toContain(s);
    // Conditional row: contract not signed, so the button shows; signed hides it.
    const signed = toTemplateData({ ...renderData, item: { ...renderData.item, fields: { ...renderData.item.fields, signed: { id: 'signed', type: 'boolean', text: 'v', checked: true } } } });
    expect(htmlToText(await engine.parseAndRender(tpl.html, signed))).not.toContain('Review and sign');
  });

  it('Handlebars output fills with helpers', async () => {
    const tpl = await renderEmail(demoDesign(), { templateLanguage: 'handlebars' });
    expect(tpl.errors).toEqual([]);
    const hb = Handlebars.create();
    hb.registerHelper('eq', (a: unknown, b: unknown) => a === b);
    hb.registerHelper('not', (a: unknown) => !a);
    const out = hb.compile(tpl.html)(toTemplateData(renderData));
    const text = htmlToText(out);
    expect(text).toContain('Onboarding');
    expect(text).toContain('Ria Finance (CFO)');
    expect(text).toContain('Review and sign');
  });
});

describe('timer', () => {
  it('reads times in a zone and counts down', () => {
    const end = parseEnd('2026-12-31T18:00', 'Asia/Dubai')!;
    expect(end.toISOString()).toBe('2026-12-31T14:00:00.000Z');
    const r = remaining(end, new Date('2026-12-30T13:00:00Z'));
    expect([r.days, r.hours, r.minutes, r.expired]).toEqual([1, 1, 0, false]);
    expect(remaining(end, new Date('2027-01-01T00:00:00Z')).expired).toBe(true);
  });
  it('renders a static countdown, an image endpoint, and expired text', async () => {
    const t = createBlock('timer', { endAt: '{{item.close_date}}' });
    const d = createDesign([createRow([1], [[t]])]);
    const live = await renderEmail(d, { data: renderData, now: new Date('2026-12-29T23:59:00Z') });
    expect(live.text.replace(/\s+/g, ' ')).toContain('02 Days 00 Hours 00 Minutes');
    const img = createBlock('timer', { endAt: '2027-01-01', imageUrl: 'https://timer.example.com/t.gif?end={end}&bg={bg}' });
    const r2 = await renderEmail(createDesign([createRow([1], [[img]])]));
    expect(r2.html).toContain('https://timer.example.com/t.gif?end=2027-01-01T23%3A59%3A59.000Z&amp;bg=1f2328');
    const gone = await renderEmail(d, { data: renderData, now: new Date('2027-02-01T00:00:00Z') });
    expect(gone.text).toContain('This offer has ended.');
  });
});

describe('quality check', () => {
  it('finds the common problems', () => {
    const img = createBlock('image', { src: 'https://x.test/a.png' });
    const btn = createBlock('button', { href: '', textColor: '#ffffff', buttonColor: '#ffeb3b' });
    const txt = createBlock('text', { html: '<p>Hi {{item.nope}} <a href="javascript:x">x</a></p>', color: '#cccccc' });
    const d = createDesign([createRow([1], [[img, btn, txt]])]);
    const codes = checkDesign(d, { schema: dealSchema, html: 'x'.repeat(110 * 1024) }).map((i) => i.code);
    for (const c of ['image-alt', 'link-empty', 'contrast', 'merge-tag', 'link-invalid', 'size', 'preheader']) expect(codes).toContain(c);
    expect(contrastRatio('#000', '#fff')).toBe(21);
  });

  it('applies WCAG large-text rules: 24px, or 18.66px bold', () => {
    // #767676 on white is 4.54:1; #949494 is 3.03:1 (passes only as large text).
    const small = createBlock('heading', { html: 'Hi', level: 3, fontSize: 16, fontWeight: 700, color: '#949494' });
    const big = createBlock('heading', { html: 'Hi', level: 1, fontSize: 28, fontWeight: 700, color: '#949494' });
    const bold19 = createBlock('heading', { html: 'Hi', level: 2, fontSize: 19, fontWeight: 700, color: '#949494' });
    const text18 = createBlock('text', { html: 'Hi', fontSize: 18, color: '#949494' });
    const d = createDesign([createRow([1], [[small, big, bold19, text18]])]);
    const ids = checkDesign(d).filter((i) => i.code === 'contrast').map((i) => i.nodeId);
    expect(ids).toContain(small.id);
    expect(ids).toContain(text18.id);
    expect(ids).not.toContain(big.id);
    expect(ids).not.toContain(bold19.id);
  });

  it('checks coloured spans, rgba colours, tables and menus', () => {
    const span = createBlock('text', { html: '<p>Fine <span style="color: #dddddd">faint</span></p>', color: '#111111' });
    const faded = createBlock('text', { html: 'Hi', color: 'rgba(0, 0, 0, 0.3)' });
    const table = createBlock('table', { color: '#cccccc' });
    const menu = createBlock('menu', { color: '#dddddd' });
    const d = createDesign([createRow([1], [[span, faded, table, menu]])]);
    const ids = checkDesign(d).filter((i) => i.code === 'contrast').map((i) => i.nodeId);
    for (const b of [span, faded, table, menu]) expect(ids).toContain(b.id);
  });

  it('offers fixes, accepts decorative images and flags vague links', () => {
    const img = createBlock('image', { src: 'https://x.test/a.png' });
    const deco = createBlock('image', { src: 'https://x.test/b.png', decorative: true });
    const h1 = createBlock('heading', { html: 'A', level: 1 });
    const h3 = createBlock('heading', { html: 'B', level: 3 });
    const vague = createBlock('text', { html: '<p><a href="https://x.test">click here</a></p>' });
    const d = createDesign([createRow([1], [[img, deco, h1, h3, vague]]), createRow([1])]);
    const issues = checkDesign(d);
    expect(issues.find((i) => i.code === 'image-alt' && i.nodeId === img.id)?.fix).toMatchObject({ label: 'Mark as decorative', labelText: { key: 'Mark as decorative' }, patch: { decorative: true } });
    expect(issues.some((i) => i.code === 'image-alt' && i.nodeId === deco.id)).toBe(false);
    expect(issues.find((i) => i.code === 'heading-order')?.fix?.patch).toEqual({ level: 2 });
    expect(issues.find((i) => i.code === 'empty-row')?.fix?.remove).toBe(true);
    expect(issues.some((i) => i.code === 'link-text' && i.nodeId === vague.id)).toBe(true);
  });

  it('renders decorative images with an empty alt', async () => {
    const deco = createBlock('image', { src: 'https://x.test/b.png', alt: 'ignored', decorative: true });
    const r = await renderEmail(createDesign([createRow([1], [[deco]])]));
    expect(r.html).toMatch(/<img[^>]+alt=""/);
  });
});

describe('dark mode and text', () => {
  it('adds dark styles and a text part', async () => {
    const d = demoDesign();
    d.body.darkMode = { backgroundColor: '#111', contentBackgroundColor: '#1b1e24', textColor: '#eee', linkColor: '#8ab4ff' };
    const r = await renderEmail(d, { data: renderData });
    expect(r.html).toContain('prefers-color-scheme: dark');
    expect(r.html).toContain('name="color-scheme"');
    expect(r.html).toContain('[data-ogsc]');
    expect(r.text).toContain('Review and sign (https://crm.example.com/deals/555)');
    expect(r.sizeKb).toBeLessThan(60);
  });
});

describe('plugins, fonts and locking', () => {
  it('renders custom blocks with merge tags resolved', async () => {
    const d = createDesign();
    const r = createRow([1]);
    r.columns[0].blocks = [createBlock('custom', { kind: 'promo', values: { code: 'SAVE10', note: '{{item.name}}' } })];
    d.rows = [r];
    const out = await renderEmail(d, {
      data: renderData,
      customBlocks: { promo: { toHtml: (v, ctx) => `<b class="promo">${ctx.resolve(v.code)} for ${ctx.resolve(v.note)}</b>` } },
    });
    expect(out.html).toContain('SAVE10 for Acme &lt;Corp&gt; renewal');
    const missing = await renderEmail(d, {});
    expect(missing.warnings.join(' ')).toContain('No renderer for custom block');
  });

  it('adds web font links only for fonts in use', async () => {
    const d = createDesign();
    d.body.webFonts = [{ name: 'Inter', url: 'https://fonts.googleapis.com/css2?family=Inter' }];
    d.body.fontFamily = 'Inter, Arial, sans-serif';
    const r = createRow([1]);
    r.columns[0].blocks = [createBlock('text', { html: '<p>Hello</p>' })];
    d.rows = [r];
    expect((await renderEmail(d)).html).toContain('fonts.googleapis.com/css2?family=Inter');
    d.body.fontFamily = 'Arial, sans-serif';
    expect((await renderEmail(d)).html).not.toContain('family=Inter');
  });

  it('keeps lock flags through normalize and render', async () => {
    const d = demoDesign();
    const { normalizeDesign } = await import('../src/schema');
    const n = normalizeDesign(JSON.parse(JSON.stringify(d))).design;
    expect(n.rows[0].locked).toBe(true);
    expect((await renderEmail(n)).errors).toEqual([]);
  });
});
