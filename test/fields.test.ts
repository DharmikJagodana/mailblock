import { describe, expect, it } from 'vitest';
import { DEFAULT_FIELDS, resolveField, visibleLength } from '../src/editor/fields';
import { previewText } from '../src/editor/FieldDialog';

describe('field options', () => {
  it('merges the app options over the built-in ones', () => {
    expect(resolveField('Subject')).toEqual({ name: 'Subject', ...DEFAULT_FIELDS.Subject });
    expect(resolveField('Subject', { Subject: { maxChars: 50 } })).toMatchObject({ name: 'Subject', maxChars: 50, rows: 2, expandable: true, preview: 'inbox' });
    expect(resolveField('Width', { Width: { hidden: true } })).toEqual({ name: 'Width', hidden: true });
  });

  it('counts merge tags as what the reader sees', () => {
    const text = (tag: string) => (tag.trim() === 'item.name' ? 'Dana' : '');
    expect(visibleLength('Hi {{item.name}}!', text)).toBe(8);
    expect(visibleLength('Hi {{ item.name | date }}', text)).toBe(3);
    expect(visibleLength('No tags', text)).toBe(7);
    expect(visibleLength('Broken {{tag', text)).toBe(12);
    expect(visibleLength('😀😀', text)).toBe(2);
  });

  it('previews tags as sample values or labels', () => {
    const tags = [{ value: 'item.name', label: 'Name' }];
    expect(previewText('Quote for {{item.name}}', tags, null)).toBe('Quote for [Name]');
    expect(previewText('Hi {{ other.path | upper }}', tags, null)).toBe('Hi [other.path]');
    expect(previewText('Quote for {{item.name}}', tags, { item: { id: '1', name: 'Acme', column_values: [] } as any })).toBe('Quote for Acme');
  });
});
