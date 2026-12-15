import { describe, expect, it } from 'vitest';
import * as api from '../src/api';
import { normalizeDesign, validateDesign } from '../src/schema';
import { renderEmail } from '../src/render/node';
import { demoDesign } from '../playground/demo';
import { renderData } from './fixtures/deal';
import type { EmailDesign } from '../src/schema/types';

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.freeze(o);
    Object.values(o as object).forEach(deepFreeze);
  }
  return o;
}

const base = () => {
  let { design } = api.createDesign({ body: { backgroundColor: '#f4f4f4' } });
  const a = api.addRow(design, { row: { columns: [1, 1], name: 'A', blocks: [[{ type: 'heading', props: { html: 'Hello' } }], [{ type: 'text' }]] } });
  const b = api.addRow(a.design, { row: { name: 'B' } });
  const c = api.addRow(b.design, { row: { name: 'C' } });
  return { design: deepFreeze(c.design), A: a.id, B: b.id, C: c.id };
};

const names = (d: EmailDesign) => d.rows.map((r) => r.name);

describe('zod schemas', () => {
  it('accept real designs and report precise problems', () => {
    expect(validateDesign(demoDesign()).issues).toEqual([]);
    expect(validateDesign(normalizeDesign(JSON.parse(JSON.stringify(demoDesign()))).design).ok).toBe(true);
    const bad = demoDesign() as any;
    bad.rows[1].columns[0].blocks[0].props.align = 'middle';
    const r = validateDesign(bad);
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.path)).toEqual(['rows.1.columns.0.blocks.0.props.align']);
    // Cross-checks run once the shapes are valid.
    const bad2 = demoDesign() as any;
    bad2.rows[2].cells = [1];
    bad2.rows[3].group = 'ghost';
    expect(validateDesign(bad2).issues.map((i) => i.path)).toEqual(['rows.2.columns', 'rows.3.group']);
  });
});

describe('rows', () => {
  it('add, position, move, duplicate, replace, update, remove without touching the input', () => {
    const { design, A, B, C } = base();
    expect(names(design)).toEqual(['A', 'B', 'C']);
    const x = api.addRow(design, { row: { name: 'X' }, position: { before: B } });
    expect(names(x.design)).toEqual(['A', 'X', 'B', 'C']);
    expect(names(api.addRow(design, { row: { name: 'S' }, position: 'start' }).design)).toEqual(['S', 'A', 'B', 'C']);
    expect(names(api.moveRow(design, { rowId: A, position: 'end' }).design)).toEqual(['B', 'C', 'A']);
    expect(names(api.moveRow(design, { rowId: C, position: 0 }).design)).toEqual(['C', 'A', 'B']);
    expect(names(api.moveRow(design, { rowId: A, position: { after: B } }).design)).toEqual(['B', 'A', 'C']);
    const dup = api.duplicateRow(design, { rowId: A });
    expect(names(dup.design)).toEqual(['A', 'A', 'B', 'C']);
    expect(dup.design.rows[1].columns[0].blocks[0].id).not.toBe(design.rows[0].columns[0].blocks[0].id);
    const rep = api.replaceRow(design, { rowId: B, row: { columns: 3, blocks: [[{ type: 'button', props: { text: 'Buy' } }]] } });
    expect(rep.design.rows[1].id).toBe(B);
    expect(rep.design.rows[1].cells).toEqual([1, 1, 1]);
    expect((rep.design.rows[1].columns[0].blocks[0].props as any).text).toBe('Buy');
    const up = api.updateRow(design, { rowId: B, props: { padding: '40px' }, locked: true });
    expect(up.design.rows[1].props.padding).toBe('40px');
    expect(up.design.rows[1].props.stackOnMobile).toBe(true);
    expect(up.design.rows[1].locked).toBe(true);
    expect(names(api.removeRow(design, { rowId: B }).design)).toEqual(['A', 'C']);
    expect(names(design)).toEqual(['A', 'B', 'C']);
  });

  it('throws clear errors', () => {
    const { design } = base();
    expect(() => api.removeRow(design, { rowId: 'nope' })).toThrow(/No row with id "nope"/);
    expect(() => api.addRow(design, { row: { columns: [1, 1, 1, 1, 1] } })).toThrow(/1 to 4 columns/);
    expect(() => api.addRow(design, { position: { after: 'zzz' } })).toThrow(api.MailblocksError);
    expect(() => api.updateRow(design, { rowId: design.rows[0].id, props: { padding: 5 as any } })).toThrow(/props.padding/);
  });
});

describe('columns', () => {
  it('add, update width, move, replace, set widths and remove', () => {
    const { design, A, B } = base();
    const [c1, c2] = design.rows[0].columns.map((c) => c.id);
    const add = api.addColumn(design, { rowId: A, width: 2, position: { after: c1 }, blocks: [{ type: 'image', props: { src: 'https://x.test/a.png', alt: 'A' } }] });
    expect(add.design.rows[0].cells).toEqual([1, 2, 1]);
    expect(add.design.rows[0].columns[1].id).toBe(add.id);
    expect(api.getColumn(add.design, { columnId: add.id }).width).toBe(2);
    expect(api.updateColumn(design, { columnId: c2, width: 3, props: { backgroundColor: '#eee' } }).design.rows[0].cells).toEqual([1, 3]);
    expect(api.setColumnWidths(design, { rowId: A, widths: [1, 2] }).design.rows[0].cells).toEqual([1, 2]);
    expect(() => api.setColumnWidths(design, { rowId: A, widths: [1] })).toThrow(/give 2 widths/);
    const moved = api.moveColumn(design, { columnId: c2, rowId: B, position: 'start' });
    expect(moved.design.rows[0].columns.map((c) => c.id)).toEqual([c1]);
    expect(moved.design.rows[1].columns[0].id).toBe(c2);
    const rep = api.replaceColumn(design, { columnId: c1, blocks: [{ type: 'spacer' }, { type: 'divider' }] });
    expect(rep.design.rows[0].columns[0].blocks.map((b) => b.type)).toEqual(['spacer', 'divider']);
    const kept = api.removeColumn(design, { columnId: c2, keepBlocks: true });
    expect(kept.design.rows[0].columns[0].blocks.map((b) => b.type)).toEqual(['heading', 'text']);
    expect(kept.design.rows[0].cells).toEqual([1]);
    expect(() => api.removeColumn(kept.design, { columnId: c1 })).toThrow(/only column/);
    let four = design;
    four = api.addColumn(four, { rowId: A }).design;
    four = api.addColumn(four, { rowId: A }).design;
    expect(() => api.addColumn(four, { rowId: A })).toThrow(/at most 4/);
  });
});

describe('blocks', () => {
  it('add, update, replace, move, duplicate, remove', () => {
    const { design, B } = base();
    const col = design.rows[1].columns[0].id;
    const add = api.addBlock(design, { columnId: col, block: { type: 'button', props: { text: 'Pay now', href: '{{item.url}}' } } });
    const b = api.getBlock(add.design, { blockId: add.id });
    expect(b.rowId).toBe(B);
    expect((b.props as any).buttonColor).toBeTruthy();
    const up = api.updateBlock(add.design, { blockId: add.id, props: { buttonColor: '#111111' }, hideOn: 'mobile' });
    expect((api.getBlock(up.design, { blockId: add.id }).props as any).text).toBe('Pay now');
    expect(api.getBlock(up.design, { blockId: add.id }).hideOn).toBe('mobile');
    expect(() => api.updateBlock(add.design, { blockId: add.id, props: { colour: 'red' } })).toThrow(/Unrecognized key/);
    expect(() => api.addBlock(design, { columnId: col, block: { type: 'carousel' as any } })).toThrow(/Unknown block type/);
    const rep = api.replaceBlock(add.design, { blockId: add.id, block: { type: 'text', props: { html: '<p>Hi</p>' } } });
    expect(api.getBlock(rep.design, { blockId: add.id }).type).toBe('text');
    const target = design.rows[0].columns[1].id;
    const mv = api.moveBlock(add.design, { blockId: add.id, columnId: target, position: 0 });
    expect(mv.design.rows[0].columns[1].blocks[0].id).toBe(add.id);
    expect(mv.design.rows[1].columns[0].blocks).toHaveLength(0);
    const dup = api.duplicateBlock(add.design, { blockId: add.id });
    expect(dup.design.rows[1].columns[0].blocks.map((x) => x.id)).toEqual([add.id, dup.id]);
    expect(api.removeBlock(add.design, { blockId: add.id }).design.rows[1].columns[0].blocks).toHaveLength(0);
    expect(api.listBlocks(add.design, { type: 'button' })).toHaveLength(1);
  });
});

describe('groups', () => {
  it('create, keep contiguous, ungroup and remove', () => {
    const { design, A, B, C } = base();
    expect(() => api.createGroup(design, { rowIds: [A, C] })).toThrow(/next to each other/);
    const g = api.createGroup(design, { rowIds: [B, C], name: 'Product', gap: 12 });
    expect(g.design.rows.map((r) => r.group ?? null)).toEqual([null, g.id, g.id]);
    const between = api.addRow(g.design, { row: { name: 'M' }, position: { after: B } });
    expect(between.design.rows[2].group).toBe(g.id);
    expect(api.moveRow(g.design, { rowId: C, position: 0 }).design.rows[0].group ?? null).toBe(null);
    expect(() => api.setRowGroup(between.design, { rowId: between.id, groupId: null })).toThrow(/first or last/);
    expect(api.setRowGroup(g.design, { rowId: A, groupId: g.id }).design.rows[0].group).toBe(g.id);
    expect(api.ungroup(g.design, { groupId: g.id }).design.groups).toEqual({});
    expect(names(api.removeGroup(g.design, { groupId: g.id }).design)).toEqual(['A']);
    expect(api.getOutline(g.design).groups[g.id].rowIds).toEqual([B, C]);
  });
});

describe('operation registry', () => {
  it('runs by name with untrusted input and never throws', () => {
    const { design } = base();
    expect(api.runOperation('nope', design, {})).toMatchObject({ ok: false, error: { code: 'unknown_operation' } });
    expect(api.runOperation('remove_row', design, { rowId: 'x' })).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(api.runOperation('add_row', design, { row: { columns: 'two' } })).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    const d = api.runOperation('describe_block', null, { type: 'button' });
    expect(d.ok && (d.result as any).defaults.text).toBeTruthy();
  });

  it('applies a batch, all or nothing, with $n references', async () => {
    const { design } = api.createDesign();
    const out = api.applyOperations(design, [
      { op: 'add_row', input: { row: { columns: [1], blocks: [[{ type: 'heading', props: { html: 'Order {{item.name}}' } }]] } } },
      { op: 'add_row', input: { row: { columns: [1, 2] } } },
      { op: 'update_row', input: { rowId: '$2', props: { padding: '0px 24px' } } },
      { op: 'create_group', input: { rowIds: ['$2'], name: 'Line', repeat: { source: { kind: 'children' }, limit: 0, moreText: '' } } },
    ]);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const col = out.design.rows[1].columns[1].id;
    const more = api.applyOperations(out.design, [{ op: 'add_block', input: { columnId: col, block: { type: 'text', props: { html: '<p>{{item.name}}</p>' } } } }]);
    expect(more.ok).toBe(true);
    if (!more.ok) return;
    expect(validateDesign(more.design).issues).toEqual([]);
    const html = (await renderEmail(more.design, { data: renderData })).html;
    for (const child of renderData.item.children ?? []) expect(html).toContain(child.name);
    const fail = api.applyOperations(design, [{ op: 'add_row' }, { op: 'remove_row', input: { rowId: 'missing' } }]);
    expect(fail).toMatchObject({ ok: false, step: 2, error: { code: 'not_found' } });
  });

  it('exports a JSON Schema tool definition for every operation', () => {
    const defs = api.operationToolDefs();
    expect(defs.length).toBe(api.OPERATIONS.length);
    for (const d of defs) expect(d.inputSchema.type).toBe('object');
    expect(JSON.stringify(defs.find((d) => d.name === 'add_row')!.inputSchema)).toContain('columns');
  });
});
