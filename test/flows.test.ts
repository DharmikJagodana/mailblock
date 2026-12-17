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
