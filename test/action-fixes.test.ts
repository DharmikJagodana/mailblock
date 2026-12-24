import { describe, expect, it } from 'vitest';
import { safeImageUrl, safeUrl } from '../src/data/format';
import { copySelection, pasteClipboard } from '../src/editor/clipboard';
import { checkDesign } from '../src/quality/check';
import { renderEmail } from '../src/render/node';
import { atBaseSize, baseSizeBlocks, setBaseSize } from '../src/schema/baseSize';
import { createBlock, createDesign, createRow } from '../src/schema/defaults';
import { insertBlock, removeBlock, removeRow } from '../src/schema/ops';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const sizes = (d: ReturnType<typeof createDesign>) => d.rows[0].columns[0].blocks.map((b) => (b.props as { fontSize?: number }).fontSize);

describe('base size', () => {
  const design = createDesign([createRow([1], [[createBlock('heading'), createBlock('text'), createBlock('text', { fontSize: 16 }), createBlock('button'), createBlock('table')]])]);

  it('changes the blocks that use it and leaves the ones with a size of their own', () => {
    expect(sizes(setBaseSize(design, 18))).toEqual([26, 18, 16, 18, 13]);
  });
  it('does not pick up a block passed on the way when the first set of blocks is kept', () => {
    const ids = baseSizeBlocks(design);
    expect(sizes([15, 16, 17].reduce((d, n) => setBaseSize(d, n, ids), design))).toEqual([26, 17, 16, 17, 13]);
  });
  it('gives new body text the base size', () => {
    expect(atBaseSize(createBlock('text'), 18).props).toMatchObject({ fontSize: 18 });
    expect(atBaseSize(createBlock('heading'), 18).props).toMatchObject({ fontSize: 26 });
  });
});

describe('paste with nothing selected', () => {
  const [a, b, c] = [createBlock('heading'), createBlock('text'), createBlock('button')];
  const design = createDesign([createRow([1], [[a, b, c]]), createRow([1], [[createBlock('divider')]])]);
  const types = (d: typeof design) => d.rows.map((r) => r.columns[0].blocks.map((x) => x.type));

  it('puts a cut block back where it was', () => {
    copySelection(design, { kind: 'block', id: b.id }, true);
    expect(types(pasteClipboard(removeBlock(design, b.id), { kind: 'body' })!.design)).toEqual(types(design));
  });
  it('puts a cut row back where it was', () => {
    copySelection(design, { kind: 'row', id: design.rows[0].id }, true);
    expect(types(pasteClipboard(removeRow(design, design.rows[0].id), { kind: 'body' })!.design)).toEqual(types(design));
  });
  it('puts a copied block in a new row at the end, also when its column is gone', () => {
    copySelection(design, { kind: 'block', id: b.id });
    expect(types(pasteClipboard(design, { kind: 'body' })!.design)).toEqual([...types(design), ['text']]);
    copySelection(design, { kind: 'block', id: b.id }, true);
    expect(types(pasteClipboard(removeRow(design, design.rows[0].id), { kind: 'body' })!.design)).toEqual([['divider'], ['text']]);
  });
  it('still pastes after a selected block', () => {
    copySelection(design, { kind: 'block', id: c.id });
    const d = pasteClipboard(insertBlock(design, design.rows[1].columns[0].id, 0, createBlock('spacer')), { kind: 'block', id: a.id })!.design;
    expect(types(d)[0]).toEqual(['heading', 'button', 'text', 'button']);
  });
});

describe('images stored in the email', () => {
  it('are allowed for pictures only, and never as SVG', () => {
    expect(safeImageUrl(PNG)).toBe(PNG);
    expect(safeUrl(PNG)).toBe('');
    for (const bad of ['data:image/svg+xml;base64,PHN2Zz4=', 'data:text/html;base64,PGI+', 'data:image/png;base64,"onerror=x', 'javascript:alert(1)']) expect(safeImageUrl(bad), bad).toBe('');
  });
  it('show in the rendered email, and the check warns about them', async () => {
    const design = createDesign([createRow([1], [[createBlock('image', { src: PNG, alt: 'Logo' })]])]);
    expect((await renderEmail(design, { data: null } as never)).html).toContain(PNG);
    expect(JSON.stringify(checkDesign(design))).toContain('stored inside the email');
  });
});
