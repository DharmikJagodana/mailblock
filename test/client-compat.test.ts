/**
 * Every block, rendered on its own, against what Outlook for Windows (the
 * Word engine), the new Outlook, Gmail, Apple Mail and Yahoo can show.
 * Outlook for Windows pads, sizes and colours table cells only, ignores
 * padding on links and lists, and can't hide nested tables with CSS: these
 * tests keep the renderer on the patterns that work there.
 */
import { describe, expect, it } from 'vitest';
import { renderEmail } from '../src/render/node';
import { checkClientSupport } from '../src/compat';
import { createBlock, createDesign, createRow, defaultRepeaterColumn } from '../src/schema';
import { BLOCK_TYPES } from '../src/schema/zod';
import type { Block, EmailDesign } from '../src/schema/types';
import { renderData } from './fixtures/deal';

const IMG = 'https://example.com/photo.jpg';
const NOW = new Date('2026-12-16T00:00:00Z');
const promo = {
  toHtml: (v: Record<string, string>, c: { resolve: (s: string) => string }) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="border:2px dashed #3b5bdb;padding:16px;">${c.resolve(v.code)}</td></tr></table>`,
};

/** One sample of each block type, filled in so it renders its real output. */
const SAMPLES: Record<string, Block> = {
  text: createBlock('text', { html: '<p>Hello <strong>there</strong> <a href="https://example.com">link</a></p>' }),
  heading: createBlock('heading', { html: 'Heading', level: 2 }),
  image: createBlock('image', { src: IMG, alt: 'A lake', href: 'https://example.com', borderRadius: 8 }),
  button: createBlock('button', { href: 'https://example.com', border: { width: 2, style: 'solid', color: '#111111' } }),
  divider: createBlock('divider', { style: 'dashed', widthPercent: 50 }),
  spacer: createBlock('spacer', { height: 30 }),
  html: createBlock('html', { html: '<table role="presentation"><tr><td style="padding:8px">Custom</td></tr></table>' }),
  social: createBlock('social'),
  menu: createBlock('menu', { items: [{ text: 'Home', href: 'https://example.com' }, { text: 'Blog', href: 'https://example.com/blog' }] }),
  video: createBlock('video', { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }),
  table: createBlock('table'),
  field: createBlock('field', { path: 'name', label: 'Deal', labelPosition: 'top' }),
  repeater: createBlock('repeater', { columns: [defaultRepeaterColumn('name', 'Name')], showTotals: true }),
  timer: createBlock('timer', { endAt: '2030-01-01T00:00' }),
  custom: createBlock('custom', { kind: 'promo', values: { code: 'SAVE10' } }),
};

async function render(blocks: Block[], tweak?: (d: EmailDesign) => void) {
  const d = createDesign([createRow([1], [blocks])]);
  tweak?.(d);
  const r = await renderEmail(d, { data: renderData, now: NOW, customBlocks: { promo } });
  expect(r.errors).toEqual([]);
  return r.html;
}

describe('every block in every email client', () => {
  it('has a sample for every block type', () => {
    expect(Object.keys(SAMPLES).sort()).toEqual([...BLOCK_TYPES].sort());
  });

  for (const [type, block] of Object.entries(SAMPLES)) {
    it(`${type}: nothing Outlook for Windows or other clients lose beyond rounded corners`, async () => {
      const html = await render([block]);
      const problems = checkClientSupport(html).issues.filter((i) => i.level !== 'info');
      expect(problems.map((i) => `${i.feature}: ${i.clients.join(', ')}`)).toEqual([]);
    });
  }

  it('countdown boxes are table cells with a bgcolor, not padded divs', async () => {
    const html = await render([SAMPLES.timer]);
    expect(html).toMatch(/<td align="center" bgcolor="#1f2328" width="\d+" style="background-color:#1f2328;[^"]*padding:12px 10px;/);
    expect(html).not.toMatch(/<div style="background:#1f2328/);
    expect(html).not.toContain('min-width:45px');
  });

  it('menu items sit in their own padded cells in Outlook for Windows, which ignores padding on links', async () => {
    const html = await render([SAMPLES.menu]);
    expect(html).toContain('<!--[if mso]><table role="presentation" border="0" cellpadding="0" cellspacing="0" align="center"><tr><![endif]-->');
    expect(html).toMatch(/<!--\[if mso\]><td style="padding:[^"]+;"><!\[endif\]--><a href="https:\/\/example.com"/);
    expect(html).toContain('<!--[if mso]></tr></table><![endif]-->');
    // The separator is a mixed colour, not opacity, which Outlook ignores.
    expect(html).not.toMatch(/opacity:\s*\.5/);
  });

  it('buttons are drawn again in VML for Outlook for Windows: rounded, a link edge to edge, and sized to the text', async () => {
    const btn = createBlock('button', { text: 'Track your order', href: 'https://example.com/t?a=1&b=2', borderRadius: 24, fontSize: 15, innerPadding: '12px 24px' });
    const html = await render([btn]);
    const vml = /<!--\[if mso\]><tr><td align="center"[^>]*><v:roundrect [^>]*href="https:\/\/example.com\/t\?a=1&amp;b=2" style="height:(\d+)px;v-text-anchor:middle;width:(\d+)px;" arcsize="(\d+)%"/.exec(html);
    expect(vml).toBeTruthy();
    const [, h, w, arc] = vml!.map(Number);
    expect(h).toBe(Math.round(15 * 1.2 + 24));
    // About the real width: text ~120px plus 48px padding, never narrower than the text.
    expect(w).toBeGreaterThan(160);
    expect(w).toBeLessThan(210);
    expect(arc).toBe(50);
    expect(html).toContain('<w:anchorlock/><center style="color:');
    // Everyone else gets the normal button, hidden from Outlook.
    const at = html.indexOf('<!--[if !mso]><!-->', html.indexOf('<body'));
    expect(html.indexOf('Track your order')).toBeGreaterThan(at);
    expect(html.indexOf('<!--<![endif]-->', at)).toBeLessThan(html.indexOf('v:roundrect'));

    const full = await render([createBlock('button', { text: 'Go', href: 'https://example.com', fullWidth: true })]);
    // A full-width button spans the column less the block padding (600 - 2 x 10).
    expect(full).toMatch(/v-text-anchor:middle;width:580px;/);
    const bordered = await render([SAMPLES.button]);
    expect(bordered).toMatch(/strokecolor="#111111" strokeweight="2px"/);
  });

  it('lists are indented with a margin on the start side, which Outlook keeps', async () => {
    const list = createBlock('repeater', { layout: 'list', listStyle: 'bullets' });
    expect(await render([list])).toContain('<ul style="margin:0 0 0 20px;padding:0;">');
    const rtl = await render([list], (d) => {
      d.body.direction = 'rtl';
    });
    expect(rtl).toContain('<ul style="margin:0 20px 0 0;padding:0;">');
  });

  it('mobile-only blocks and rows are left out of Outlook for Windows', async () => {
    const mobileOnly = { ...createBlock('button', { text: 'Open the app', href: 'https://example.com' }), hideOn: 'desktop' } as Block;
    const html = await render([SAMPLES.text, mobileOnly]);
    const open = html.indexOf('<!--[if !mso]><!-->', html.indexOf('<body'));
    expect(open).toBeGreaterThan(0);
    expect(html.indexOf('Open the app')).toBeGreaterThan(open);
    expect(html.indexOf('<!--<![endif]-->', open)).toBeGreaterThan(html.indexOf('Open the app'));

    const d = createDesign([createRow([1], [[SAMPLES.text]]), { ...createRow([1], [[createBlock('text', { html: '<p>Phones only</p>' })]]), hideOn: 'desktop' }]);
    const r = await renderEmail(d, {});
    const at = r.html.indexOf('<!--[if !mso]><!-->', r.html.indexOf('<body'));
    expect(at).toBeGreaterThan(0);
    expect(r.html.indexOf('Phones only')).toBeGreaterThan(at);
  });

  it('desktop-only content is hidden inline for apps that drop <style>, and shown again by the stylesheet', async () => {
    const desk = (s: string) => ({ ...createBlock('text', { html: `<p>${s}</p>` }), hideOn: 'mobile' }) as Block;
    const row = (s: string, props: Record<string, unknown> = {}) => {
      const r = { ...createRow([1], [[createBlock('text', { html: `<p>${s}</p>` })]]), hideOn: 'mobile' as const };
      Object.assign(r.props, props);
      return r;
    };
    const d = createDesign([
      createRow([1], [[SAMPLES.text, desk('Desk block')]]),
      row('Desk row'),
      row('Desk full', { fullWidth: true }),
      row('Desk band', { backgroundColor: '#ffeecc' }),
    ]);
    const { html } = await renderEmail(d, {});
    expect(html).toMatch(/\.eb-dk\s*\{\s*max-height:\s*none\s*!important;?\s*\}/);
    for (const s of ['Desk block', 'Desk row', 'Desk full', 'Desk band']) {
      // Some element around the text carries eb-dk with max-height:0 inline.
      const at = html.indexOf(s);
      const before = html.slice(0, at);
      const opener = before.lastIndexOf('max-height:0;overflow:hidden;');
      expect(opener, s).toBeGreaterThan(0);
      expect(before.slice(before.lastIndexOf('<', opener), opener), s).toMatch(/class="[^"]*\beb-dk\b/);
    }
    // Cells of a table hidden on phones are left alone: they are columns, not content.
    expect(html).not.toMatch(/<(td|table)\b[^>]*style="max-height:0/);
  });

  it('headings carry their own font and colour', async () => {
    const html = await render([createBlock('heading', { html: 'Hi', level: 1, color: '#123456' })]);
    expect(html).toMatch(/<h1 style="margin:0;font-family:Arial, Helvetica, sans-serif;[^"]*color:#123456;">Hi<\/h1>/);
  });

  it('social icons are named for screen readers', async () => {
    const html = await render([SAMPLES.social]);
    for (const name of ['Facebook', 'X', 'LinkedIn', 'Instagram']) expect(html).toContain(`alt="${name}"`);
  });

  it('flags padded divs in custom HTML for Outlook for Windows', async () => {
    const html = await render([createBlock('html', { html: '<div style="border:1px solid #ccc;padding:16px">Box</div>' })]);
    const issue = checkClientSupport(html).issues.find((i) => i.feature.startsWith('Padding on div'));
    expect(issue?.clients).toEqual(['outlook-windows']);
  });

  it('row backgrounds get the Outlook (VML) image fallback', async () => {
    const html = await render([SAMPLES.heading], (d) => {
      d.rows[0].props.backgroundImage = IMG;
    });
    expect(html).toContain('<v:fill');
    expect(checkClientSupport(html).issues.find((i) => i.feature === 'Background images on content')).toBeUndefined();
  });
});

describe('the stress-test email', () => {
  it('uses every block type and holds up in every client check', async () => {
    const { stressDesign, STRESS_BLOCKS } = await import('./fixtures/stress');
    const { checkDesign } = await import('../src/quality');
    const d = stressDesign();
    const used = new Set(d.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks.map((b) => b.type))));
    expect([...used].sort()).toEqual([...BLOCK_TYPES].sort());
    const r = await renderEmail(d, { data: renderData, customBlocks: STRESS_BLOCKS, now: NOW });
    expect(r.errors).toEqual([]);
    expect(checkClientSupport(r.html, d).issues.filter((i) => i.level !== 'info')).toEqual([]);
    // Only the size note: a long email like this sits close to Gmail's cut-off on purpose.
    const quality = checkDesign(d, { html: r.html }).filter((i) => i.level !== 'info');
    expect(quality.map((i) => i.code)).toEqual(['size']);
  });

  it('light cards and notes turn into dark boxes in dark mode', async () => {
    const card = createRow([1, 1], [[createBlock('text', { backgroundColor: '#fef3c7' })], [createBlock('text')]]);
    card.columns[1].props.backgroundColor = '#f0fdf4';
    const d = createDesign([card]);
    d.body.darkMode = { backgroundColor: '#000000', contentBackgroundColor: '#111111', textColor: '#eeeeee', linkColor: '#99ccff' };
    const { html } = await renderEmail(d, {});
    expect(html).toMatch(/class="[^"]*eb-k[^"]*"[^>]*style="[^"]*background(-color)?:#fef3c7/);
    expect(html).toMatch(/<div class="[^"]*eb-k/);
    expect(html).toContain('td.eb-k, .eb-k > table, .eb-k > table > tbody > tr > td {');
  });

  it('warns about rows and tables too wide for a small phone', async () => {
    const { checkDesign } = await import('../src/quality');
    const row = createRow([1, 1, 1, 1], [[createBlock('text')], [createBlock('text')], [createBlock('text')], [createBlock('text')]]);
    row.props.stackOnMobile = false;
    const cols = ['a', 'b', 'c', 'd', 'e'].map((p) => defaultRepeaterColumn(p, p));
    const d = createDesign([row, createRow([1], [[createBlock('repeater', { columns: cols })]])]);
    expect(checkDesign(d).filter((i) => i.code === 'narrow-columns')).toHaveLength(2);
    row.props.stackOnMobile = true;
    cols[4].hideOnMobile = true;
    expect(checkDesign(d).filter((i) => i.code === 'narrow-columns')).toHaveLength(0);
  });

  it('full-width colour bands read right to left in Arabic and Hebrew', async () => {
    const band = createRow([1], [[createBlock('text')]]);
    band.props.backgroundColor = '#3b5bdb';
    const d = createDesign([band]);
    d.body.direction = 'rtl';
    const { html } = await renderEmail(d, {});
    expect(html).not.toContain('direction:ltr');
  });
});
