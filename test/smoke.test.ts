import { describe, expect, it } from 'vitest';
import { createDesign, createRow, createBlock, insertRow } from '../src/schema';
import { renderEmail } from '../src/render/node';
import { importUnlayerDesign } from '../src/importers';
import { renderData, dealItem } from './fixtures/deal';
import unlayerBase from './fixtures/unlayer-base-design.json';
import { rootScope, resolvePath, replaceTokens, repeatItems } from '../src/data/scope';

function designWith(...blocks: ReturnType<typeof createBlock>[]) {
  return insertRow(createDesign(), createRow([1], [blocks]), 0);
}

describe('data scope', () => {
  const scope = rootScope(renderData);
  it('resolves item fields, built-ins and globals', () => {
    expect(resolvePath(scope, 'item.status')?.label).toBe('Proposal sent');
    expect(resolvePath(scope, 'name')?.text).toBe(dealItem.name);
    expect(resolvePath(scope, 'company.name')?.text).toBe('Baruzo Demo');
  });
  it('supports alias prefixes', () => {
    const s = rootScope({ ...renderData, itemPrefixes: ['item', 'record'] });
    expect(resolvePath(s, 'record.deal_value')?.number).toBe(12500);
  });
  it('escapes values and keeps foreign tokens', () => {
    const out = replaceTokens('<p>{{item.name}} {{unsubscribe}}</p>', scope);
    expect(out).toBe('<p>Acme &lt;Corp&gt; renewal {{unsubscribe}}</p>');
  });
  it('repeats children with filter, sort and limit', () => {
    const { items, total } = repeatItems(scope, {
      source: { kind: 'children' },
      filter: { match: 'all', rules: [{ path: 'line_status', op: 'isNotDone', value: '' }] },
      sort: { path: 'price', dir: 'desc' },
      limit: 1,
    });
    expect(total).toBe(2);
    expect(items[0].name).toBe('Onboarding');
  });
  it('turns related, list and lookup fields into items', () => {
    expect(repeatItems(scope, { source: { kind: 'related', field: 'contacts' }, limit: 0 }).items.map((i) => i.name)).toEqual(['Sam Buyer', 'Ria Finance']);
    expect(repeatItems(scope, { source: { kind: 'list', field: 'tags' }, limit: 0 }).total).toBe(2);
    expect(repeatItems(scope, { source: { kind: 'list', field: 'contact_emails' }, limit: 0 }).items[1].name).toBe('ria@acme.test');
  });
});

describe('render', () => {
  it('renders a repeater table with totals from children', async () => {
    const rep = createBlock('repeater');
    rep.props.columns = [
      { id: 'c1', header: 'Item', path: 'name', renderer: 'auto', format: {}, align: 'left', width: '', aggregate: null, hideOnMobile: false },
      { id: 'c2', header: 'Total', path: 'total', renderer: 'number', format: { prefix: '$' }, align: 'right', width: '', aggregate: 'sum', hideOnMobile: false },
    ] as any;
    rep.props.showTotals = true;
    const res = await renderEmail(designWith(rep), { data: renderData });
    expect(res.errors).toEqual([]);
    expect(res.html).toContain('Platform licence');
    expect(res.html).toContain('Premium support');
    expect(res.html).toMatch(/13,?000/);
  });
  it('emits tokens when rendering without data', async () => {
    const f = createBlock('field');
    f.props.path = 'status';
    const res = await renderEmail(designWith(f));
    expect(res.html).toContain('{{item.status}}');
    const res2 = await renderEmail(designWith(f), { tokenPrefix: 'record' });
    expect(res2.html).toContain('{{record.status}}');
  });
});

describe('unlayer importer', () => {
  it('imports the default template and renders it', async () => {
    const { design, stats } = importUnlayerDesign(unlayerBase as any);
    expect(design.rows.length).toBeGreaterThan(0);
    expect(stats).toBeTruthy();
    const res = await renderEmail(design);
    expect(res.errors).toEqual([]);
    expect(res.sizeKb).toBeLessThan(102);
  });

  it('keeps a mailto link with a display name as one working link', async () => {
    const { design } = importUnlayerDesign(unlayerBase as any);
    const { html } = await renderEmail(design);
    // The template links "mailto:EasyMails Support <easymails@baruzotech.com>?subject=…".
    expect(html).toContain('href="mailto:easymails@baruzotech.com?subject=');
    expect(html).not.toContain('data-u-link-value');
    expect(html).not.toMatch(/>[^<]*target="_blank"/);
  });

  it('keeps the menu separator colour and a regular-weight button, like Unlayer', async () => {
    const unlayer = {
      schemaVersion: 16,
      body: {
        values: { contentWidth: '600px' },
        rows: [
          {
            cells: [1],
            values: {},
            columns: [
              {
                values: {},
                contents: [
                  { type: 'menu', values: { menu: { items: [{ text: 'Blog', link: { name: 'web', values: { href: 'https://x.test/b' } } }, { text: 'Help', link: { name: 'web', values: { href: 'https://x.test/h' } } }] }, textColor: '#6B7280', linkColor: '#4f46e5', separator: '|', layout: 'horizontal' } },
                  { type: 'button', values: { text: '<span>Go</span>', href: { name: 'web', values: { href: 'https://x.test' } }, buttonColors: { color: '#FFFFFF', backgroundColor: '#4f46e5' } } },
                  { type: 'button', values: { text: 'Bold', fontWeight: 700, href: { name: 'web', values: { href: 'https://x.test' } } } },
                ],
              },
            ],
          },
        ],
      },
    };
    const { design } = importUnlayerDesign(unlayer);
    const [menu, plain, bold] = design.rows[0].columns[0].blocks;
    expect(menu.type === 'menu' && menu.props.separatorColor).toBe('#6B7280');
    expect(plain.type === 'button' && plain.props.fontWeight).toBe(400);
    expect(bold.type === 'button' && bold.props.fontWeight).toBe(700);
    const { html } = await renderEmail(design);
    expect(html).toContain('<span aria-hidden="true" style="color:#6B7280;">|</span>');
    expect(html).toMatch(/font-weight:400;[^"]*"[^>]*>\s*Go\s*</);
  });

  it('sizes a fixed-width image as a share of its column, like Unlayer', () => {
    const { design } = importUnlayerDesign(unlayerBase as any);
    const logo = design.rows[0].columns[0].blocks[0];
    // 11% of a 500px column less 20px padding, never wider than the 144px picture.
    expect(logo.type === 'image' && logo.props.width).toBe(53);
  });
});

describe('repeating groups', () => {
  it('renders several rows once per item', async () => {
    const { createRow, createBlock, createDesign } = await import('../src/schema');
    const { groupRows, moveRow, insertRow } = await import('../src/schema/ops');
    const title = createRow([1], [[createBlock('field', { path: 'name' })]]);
    const details = createRow([1, 1], [[createBlock('field', { path: 'qty', label: 'Qty', labelPosition: 'left' })], [createBlock('field', { path: 'price' })]]);
    const note = createRow([1], [[createBlock('text', { html: '<p>Status: {{item.line_status}} for {{parent.name}}</p>' })]]);
    const outside = createRow([1], [[createBlock('text', { html: '<p>Footer</p>' })]]);
    let d = createDesign([title, details, note, outside]);
    const g = groupRows(d, [title.id, note.id], { gap: 10 });
    d = g.design;
    expect(d.rows.filter((r) => r.group === g.groupId)).toHaveLength(3);
    const res = await renderEmail(d, { data: renderData });
    expect(res.errors).toEqual([]);
    for (const name of ['Platform licence', 'Onboarding', 'Premium support']) expect(res.html).toContain(name);
    expect(res.html.match(/Acme &lt;Corp&gt; renewal/g)?.length).toBe(3);
    expect(res.html.match(/Footer/g)?.length).toBe(1);
    // A row dropped inside the group joins it; moving a member out leaves it.
    const extra = createRow([1]);
    d = insertRow(d, extra, 1);
    expect(d.rows[1].group).toBe(g.groupId);
    d = moveRow(d, extra.id, d.rows.length);
    expect(d.rows[d.rows.length - 1].group).toBeNull();
  });
});
