import { describe, expect, it } from 'vitest';
import { renderEmail } from '../src/render/node';
import { buttonHeight, checkDesign, paddingY } from '../src/quality/check';
import { createBlock, createDesign, createRow, diffDesigns, updateBlockProps, validateDesign } from '../src/schema';
import { DEFAULT_STARTERS } from '../src/editor/Starter';
import { editorShortcuts } from '../src/editor/Shortcuts';
import { dealSchema } from './fixtures/deal';

const codes = (d: ReturnType<typeof createDesign>, opts = {}) => checkDesign(d, opts).map((i) => i.code);

describe('new checks', () => {
  it('flags a missing language, and the fix sets it', () => {
    const d = createDesign([createRow([1], [[createBlock('text')]])]);
    const issue = checkDesign(d).find((i) => i.code === 'lang')!;
    expect(issue.nodeKind).toBe('body');
    expect(issue.fix?.patch).toEqual({ lang: 'en' });
    expect(codes({ ...d, body: { ...d.body, lang: 'de' } })).not.toContain('lang');
    expect(codes(d, { lang: 'fr' })).not.toContain('lang');
  });

  it('renders body.lang as the html lang, and the lang option wins', async () => {
    const d = createDesign([createRow([1], [[createBlock('text')]])]);
    d.body.lang = 'de-CH';
    expect((await renderEmail(d)).html).toMatch(/<html[^>]*lang="de-CH"/);
    expect((await renderEmail(d, { lang: 'fr' })).html).toMatch(/<html[^>]*lang="fr"/);
  });

  it('flags tables without a header row', () => {
    const table = createBlock('table', { showHeader: false, rows: [['a', 'b'], ['c', 'd']] });
    const issue = checkDesign(createDesign([createRow([1], [[table]])])).find((i) => i.code === 'table-header')!;
    expect(issue.fix?.patch).toEqual({ showHeader: true });
  });

  it('flags small text, by block and in the email settings', () => {
    const d = createDesign([createRow([1], [[createBlock('text', { fontSize: 11 })]])]);
    const small = checkDesign(d).filter((i) => i.code === 'small-text');
    expect(small).toHaveLength(1);
    expect(small[0].level).toBe('warning');
    expect(small[0].fix?.patch).toEqual({ fontSize: 14 });
    d.body.fontSize = 13;
    expect(checkDesign(d).filter((i) => i.code === 'small-text' && i.nodeKind === 'body')).toHaveLength(1);
  });

  it('measures buttons and the fix makes them 44px tall', () => {
    expect(paddingY('10px 22px')).toEqual([10, 10]);
    expect(paddingY('4px 8px 6px')).toEqual([4, 6]);
    expect(buttonHeight(14, '10px 22px')).toBe(37);
    const btn = createBlock('button', { innerPadding: '6px 12px', href: 'https://example.com', text: 'View your order' });
    let d = createDesign([createRow([1], [[btn]])]);
    const issue = checkDesign(d).find((i) => i.code === 'tap-target')!;
    expect(issue).toBeTruthy();
    d = updateBlockProps(d, btn.id, issue.fix!.patch!);
    expect(codes(d)).not.toContain('tap-target');
    // The default button is big enough.
    expect(codes(createDesign([createRow([1], [[createBlock('button', { href: 'https://example.com', text: 'View your order' })]])]))).not.toContain('tap-target');
  });
});

describe('diffDesigns', () => {
  it('lists added, removed, changed and moved rows and blocks', () => {
    const a = createBlock('text', { html: '<p>Hello</p>' });
    const b = createBlock('button', { text: 'Go', href: 'https://example.com' });
    const r1 = createRow([1], [[a]]);
    const r2 = createRow([1], [[b]]);
    const before = createDesign([r1, r2]);
    let after = updateBlockProps(before, a.id, { html: '<p>Hi</p>' });
    after = { ...after, rows: [after.rows[1], after.rows[0], createRow([1], [[createBlock('divider')]])], body: { ...after.body, preheader: 'New' } };
    after = { ...after, rows: after.rows.map((r) => (r.id === r2.id ? { ...r, columns: [{ ...r.columns[0], blocks: [] }] } : r)) };
    const changes = diffDesigns(before, after);
    const kinds = changes.map((c) => `${c.kind}:${c.node}`);
    expect(kinds).toContain('changed:body');
    expect(kinds).toContain('changed:block');
    expect(kinds).toContain('added:row');
    expect(kinds).toContain('removed:block');
    expect(kinds).toContain('moved:row');
    expect(changes.find((c) => c.node === 'body')!.summary).toMatch(/preheader/);
    expect(diffDesigns(before, before)).toEqual([]);
  });

  it('sees translations, the subject and data notes', () => {
    const t = createBlock('text', { html: '<p>Hello</p>' });
    const base = { ...createDesign([createRow([1], [[t]])]), translations: { de: { content: { [`${t.id}.html`]: { text: '<p>Hallo</p>', source: '<p>Hello</p>' } } } } };
    const edited = { ...base, translations: { de: { content: { [`${t.id}.html`]: { text: '<p>Servus</p>', source: '<p>Hello</p>' } } } } };
    const [c] = diffDesigns(base, edited);
    expect(c).toMatchObject({ kind: 'changed', node: 'translation', language: 'de', keys: [`${t.id}.html`], id: t.id, summary: 'German text changed (1 field)' });
    const added = diffDesigns(base, { ...base, translations: { ...base.translations, fr: { content: {} } } });
    expect(added.map((x) => x.summary)).toEqual(['French version added']);
    const removed = diffDesigns(base, { ...base, translations: {} });
    expect(removed.map((x) => x.summary)).toEqual(['German version removed']);
    // A changed source alone is an outdated translation, not an edit.
    const source = { ...base, translations: { de: { content: { [`${t.id}.html`]: { text: '<p>Hallo</p>', source: '<p>Hi</p>' } } } } };
    expect(diffDesigns(base, source)).toEqual([]);
    expect(diffDesigns(base, { ...base, meta: { subject: 'New' } }).map((x) => x.node)).toEqual(['subject']);
    expect(diffDesigns(base, { ...base, contract: { fields: { 'item.name': { required: true } } } }).map((x) => x.node)).toEqual(['contract']);
  });
});

describe('starters and shortcuts', () => {
  it('every starter builds a valid design', () => {
    for (const s of DEFAULT_STARTERS) {
      const rows = s.rows({ schema: dealSchema, tokenPrefix: 'item' });
      expect(rows.length).toBeGreaterThan(0);
      const r = validateDesign(createDesign(rows));
      expect(r.issues, s.id).toEqual([]);
    }
  });

  it('starters pass the check without errors or warnings', () => {
    for (const s of DEFAULT_STARTERS) {
      const d = createDesign(s.rows({ schema: dealSchema, tokenPrefix: 'item' }));
      d.body.lang = 'en';
      d.body.preheader = 'Preview';
      const bad = checkDesign(d, { schema: dealSchema, knownTags: ['unsubscribe_url'] }).filter((i) => i.level !== 'info');
      expect(bad, s.id).toEqual([]);
    }
  });

  it('lists shortcuts with the right modifier', () => {
    expect(JSON.stringify(editorShortcuts(true))).toContain('⌘');
    expect(JSON.stringify(editorShortcuts(false))).toContain('Ctrl');
  });
});

describe('language checks', () => {
  it('flags a code that is not a language tag, and RTL languages set left to right', () => {
    const d = createDesign([createRow([1], [[createBlock('text')]])]);
    d.body.lang = 'english';
    expect(checkDesign(d).find((i) => i.code === 'lang')!.level).toBe('warning');
    d.body.lang = 'ar-AE';
    const rtl = checkDesign(d).find((i) => i.code === 'lang')!;
    expect(rtl.fix?.patch).toEqual({ direction: 'rtl' });
    d.body.direction = 'rtl';
    expect(checkDesign(d).map((i) => i.code)).not.toContain('lang');
  });
});
