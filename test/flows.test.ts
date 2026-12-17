import { describe, expect, it } from 'vitest';
import { endOfContent } from '../src/schema/ops';
import type { EmailDesign } from '../src/schema/types';

const row = (id: string, extra: Record<string, unknown> = {}, text = 'Hello') => ({ id, cells: [1], columns: [{ id: `${id}c`, blocks: [{ id: `${id}b`, type: 'text', props: { html: text } }] }], ...extra });
const design = (rows: unknown[]) => ({ rows }) as unknown as EmailDesign;

describe('where new content goes with nothing selected', () => {
  it('goes before a footer with the unsubscribe link', () => {
    expect(endOfContent(design([row('a'), row('b'), row('f', {}, '<a href="{{unsubscribe_url}}">Unsubscribe</a>')]))).toBe(2);
  });
  it('goes before locked and linked rows at the end', () => {
    expect(endOfContent(design([row('a'), row('b', { locked: true }), row('c', { component: { id: 'footer', version: 1 } })]))).toBe(1);
  });
  it('goes at the end when there is no footer, or everything is footer', () => {
    expect(endOfContent(design([row('a'), row('b')]))).toBe(2);
    expect(endOfContent(design([row('a', { locked: true })]))).toBe(1);
    expect(endOfContent(design([]))).toBe(0);
  });
});

import { parentOf } from '../src/schema/ops';

describe('Esc selects one level up', () => {
  const d = {
    rows: [
      { id: 'r1', cells: [1], columns: [{ id: 'c1', blocks: [{ id: 'b1', type: 'text', props: {} }] }] },
      { id: 'r2', cells: [1, 1], group: 'g1', columns: [{ id: 'c2', blocks: [{ id: 'b2', type: 'text', props: {} }] }, { id: 'c3', blocks: [] }] },
    ],
    groups: { g1: { id: 'g1' } },
  } as unknown as EmailDesign;
  it('walks block, column, row, group, email', () => {
    expect(parentOf(d, { kind: 'block', id: 'b1' })).toEqual({ kind: 'row', id: 'r1' });
    expect(parentOf(d, { kind: 'block', id: 'b2' })).toEqual({ kind: 'column', id: 'c2' });
    expect(parentOf(d, { kind: 'column', id: 'c2' })).toEqual({ kind: 'row', id: 'r2' });
    expect(parentOf(d, { kind: 'row', id: 'r2' })).toEqual({ kind: 'group', id: 'g1' });
    expect(parentOf(d, { kind: 'row', id: 'r1' })).toEqual({ kind: 'body' });
    expect(parentOf(d, { kind: 'group', id: 'g1' })).toEqual({ kind: 'body' });
  });
});

import { repeatOf, setRepeatMode, canLeaveGroup } from '../src/schema/ops';
import { renderEmail } from '../src/render/node';
import { renderData } from './fixtures/deal';
import { createBlock, createDesign, createRow } from '../src/schema';

describe('one "repeat for each" for rows and groups', () => {
  const spec = { source: { kind: 'children' as const }, filter: null, sort: { path: 'item.name', dir: 'asc' as const }, limit: 2, moreText: 'and {{count}} more' };
  const base = () => design([row('a'), row('b'), row('c')]);

  it('turns a row repeat on and off', () => {
    const on = setRepeatMode(base(), 'b', 'row').design;
    expect(repeatOf(on, 'b').mode).toBe('row');
    expect(repeatOf(setRepeatMode(on, 'b', 'off').design, 'b')).toMatchObject({ mode: 'off', spec: null });
  });

  it('moves the settings between a row and a group of rows', () => {
    const d = { ...base(), rows: base().rows.map((r) => (r.id === 'b' ? { ...r, repeat: spec } : r)) } as EmailDesign;
    const grouped = setRepeatMode(d, 'b', 'rows');
    const b = grouped.design.rows.find((r) => r.id === 'b')!;
    expect(b.repeat).toBeNull();
    expect(b.group).toBe(grouped.groupId);
    expect(grouped.design.groups![grouped.groupId!].repeat).toEqual(spec);
    // Back to "this row": the one-row group goes away and the row keeps the settings.
    const back = setRepeatMode(grouped.design, 'b', 'row').design;
    expect(back.groups).toEqual({});
    expect(back.rows.find((r) => r.id === 'b')!.repeat).toEqual(spec);
  });

  it('turning off a shared group stops the group repeating but keeps its rows together', () => {
    const d = { ...base(), groups: { g: { id: 'g', repeat: spec, gap: 0, condition: null, hideOn: null } }, rows: base().rows.map((r) => ({ ...r, group: 'g' })) } as unknown as EmailDesign;
    const off = setRepeatMode(d, 'a', 'off').design;
    expect(off.groups!.g.repeat).toBeNull();
    expect(off.rows.every((r) => r.group === 'g')).toBe(true);
  });

  it('only an edge row can leave a group to repeat on its own', () => {
    const d = { ...base(), groups: { g: { id: 'g', repeat: spec, gap: 0, condition: null, hideOn: null } }, rows: base().rows.map((r) => ({ ...r, group: 'g' })) } as unknown as EmailDesign;
    expect(canLeaveGroup(d, 'b')).toBe(false);
    expect(setRepeatMode(d, 'b', 'row').design).toBe(d);
    const out = setRepeatMode(d, 'c', 'row').design;
    expect(out.rows.find((r) => r.id === 'c')).toMatchObject({ group: null, repeat: spec });
    expect(out.rows.filter((r) => r.group === 'g').map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('a repeated row shows the "and N more" line like a group does', async () => {
    const d = createDesign();
    const r = createRow([1]);
    r.columns[0].blocks.push(createBlock('text', { html: '<p>{{item.name}}</p>' }));
    r.repeat = { ...spec, sort: null };
    d.rows = [r];
    const { html } = await renderEmail(d, { data: renderData });
    expect(html).toContain('Platform licence');
    expect(html).not.toContain('Premium support');
    expect(html).toContain('and 1 more');
  });
});
