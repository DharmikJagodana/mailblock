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
