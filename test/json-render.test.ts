import { describe, expect, it } from 'vitest';
import * as api from '../src/api';
import * as lib from '../src/library';
import { checkClientSupport } from '../src/compat';
import { fromPlainData, toFieldValue } from '../src/data';
import { renderJson } from '../src/render/node';

function design() {
  let d = api.createDesign().design;
  d = api.updateBody(d, { props: { preheader: 'Quote for {{item.name}}' } }).design;
  const r = api.addRow(d, {
    row: {
      blocks: [[
        { type: 'heading', props: { html: 'Hello {{item.contact}}' } },
        { type: 'image', props: { src: 'https://cdn.test/hero.png', alt: '' } },
        { type: 'text', props: { html: '<p>Total {{item.amount}}</p>' } },
        { type: 'button', props: { text: 'Open', href: '{{item.url}}' } },
        { type: 'repeater', props: { columns: [{ id: 'c1', header: 'Line', path: 'name', renderer: 'auto', format: {}, align: 'left', width: 0 }, { id: 'c2', header: 'Qty', path: 'qty', renderer: 'auto', format: {}, align: 'right', width: 0 }] } },
      ]],
    },
  });
  return { d: r.design, ids: r.design.rows[0].columns[0].blocks.map((b) => b.id) };
}

const plain = {
  item: { name: 'Acme renewal', contact: 'Dana', amount: 12500, url: 'https://app.test/q/1', close_date: '2026-12-31', status: { label: 'Won', color: '#00c875' }, owners: [{ name: 'Sam', email: 'sam@acme.test' }], lines: [{ name: 'Licence', qty: 10 }, { name: 'Support', qty: 2 }] },
  globals: { company: { name: 'Baruzo' } },
  locale: 'de-DE',
};

describe('plain JSON data', () => {
  it('guesses types', () => {
    expect(toFieldValue('a', 5).type).toBe('number');
    expect(toFieldValue('d', '2026-12-31')).toMatchObject({ type: 'date', date: '2026-12-31' });
    expect(toFieldValue('s', { label: 'Won', color: '#0c0' })).toMatchObject({ type: 'status', label: 'Won', color: '#0c0' });
    expect(toFieldValue('p', [{ name: 'Sam', email: 's@x.test' }]).type).toBe('people');
    expect(toFieldValue('t', ['a', 'b'])).toMatchObject({ type: 'tags', text: 'a, b' });
    const data = fromPlainData(plain, { childrenKey: 'lines' });
    expect(data.item.name).toBe('Acme renewal');
    expect(data.item.children).toHaveLength(2);
    expect(data.item.fields.lines).toBeUndefined();
    expect(data.item.children![1].fields.qty.number).toBe(2);
  });
});

describe('content for AI', () => {
  it('lists, describes and writes content', () => {
    const { d, ids } = design();
    const fields = api.contentFields(d);
    expect(fields.map((f) => f.key)).toEqual(expect.arrayContaining(['email.subject', 'email.preheader', `${ids[0]}.html`, `${ids[3]}.text`, `${ids[3]}.href`, `${ids[1]}.alt`]));
    const schema = api.contentJsonSchema(d) as { properties: Record<string, { description: string }> };
    expect(schema.properties[`${ids[3]}.text`].description).toMatch(/Row 1 › column 1 › button.*30 characters/);
    const r = api.setContent(d, { content: { 'email.subject': 'Your quote, {{item.contact}}', [`${ids[0]}.html`]: 'Hi <script>x</script><strong>there</strong>', [`${ids[3]}.text`]: 'A very very long button label that nobody reads' } });
    expect(r.design.meta?.subject).toBe('Your quote, {{item.contact}}');
    expect((r.design.rows[0].columns[0].blocks[0].props as any).html).not.toContain('script');
    expect(r.warnings.some((w) => w.key === `${ids[3]}.text`)).toBe(true);
    expect(() => api.setContent(d, { content: { [`${ids[3]}.href`]: 'javascript:alert(1)' } })).toThrow(/not a safe link/);
    expect(() => api.setContent(d, { content: { nope: 'x' } })).toThrow();
    expect(api.runOperation('set_content', d, { content: { 'email.preheader': 'New' } }).ok).toBe(true);
  });
});

describe('renderJson', () => {
  it('renders a design with plain data into client-ready HTML', async () => {
    const { d, ids } = design();
    const r = await renderJson({ design: d, data: plain, childrenKey: 'lines', subject: 'Quote for {{item.name}}', content: { [`${ids[1]}.alt`]: 'Team photo' } });
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.subject).toBe('Quote for Acme renewal');
    expect(r.preheader).toBe('Quote for Acme renewal');
    expect(r.html).toMatch(/^<!doctype html><html lang="de-DE" dir="ltr"/);
    expect(r.html).toContain('<title>Quote for Acme renewal</title>');
    expect(r.html).toContain('x-apple-disable-message-reformatting');
    expect(r.html).toContain('format-detection');
    expect(r.html).toContain('<!--[if mso]>');
    expect(r.html).toContain('alt="Team photo"');
    expect(r.html).toContain('Hello Dana');
    expect(r.html).toContain('Licence');
    expect(r.html).toContain('&zwnj;');
    expect(r.text).toContain('Hello Dana');
    expect(r.compatibility!.issues.find((i) => i.feature === 'No html lang')).toBeUndefined();
    expect(r.compatibility!.issues.find((i) => i.feature === 'Images without alt text')).toBeUndefined();
  });

  it('renders a stored template at a version with a stored theme', async () => {
    const store = lib.createMemoryLibrary();
    const { d } = design();
    await lib.saveTemplate(store, 'quote', d, { name: 'Quote' });
    await lib.publishTheme(store, 'acme', { tokens: { color: { primary: '#5b21b6' } } }, { name: 'Acme' });
    const r = await renderJson({ template: { id: 'quote' }, theme: { themeId: 'acme', version: 1 }, data: plain, output: { mjml: true, text: false } }, { templates: store, themes: store, components: store });
    expect(r.versions.template).toEqual({ id: 'quote', version: 1 });
    expect(r.versions.theme).toEqual([{ themeId: 'acme', version: 1 }]);
    expect(r.html).toContain('#5b21b6');
    expect(r.mjml).toContain('<mjml');
    expect(r.text).toBeUndefined();
    await expect(renderJson({ design: d, nope: 1 } as never)).rejects.toThrow();
  });
});

describe('client support', () => {
  it('flags features clients drop', () => {
    const html = '<html><head><style>.a:hover{color:red}</style></head><body><img src="https://x.test/a.svg"><img alt="" src="data:image/png;base64,xx"><div style="display:flex;border-radius:8px;box-shadow:0 0 1px #000"></div></body></html>';
    const r = checkClientSupport(html);
    const f = r.issues.map((i) => i.feature);
    expect(f).toEqual(expect.arrayContaining(['SVG images', 'Images embedded as data: URLs', 'Flexbox or grid layout (custom HTML/CSS)', 'Rounded corners', 'Box shadows', 'Hover effects', 'Images without alt text', 'No html lang']));
    expect(r.byClient['outlook-windows'].errors).toBeGreaterThan(0);
    expect(r.byClient['apple-mail'].errors).toBe(0);
  });
});
