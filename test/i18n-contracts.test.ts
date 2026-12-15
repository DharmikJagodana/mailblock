import { describe, expect, it } from 'vitest';
import { renderEmail, renderJson } from '../src/render/node';
import { checkDesign, editDistance } from '../src/quality/check';
import { createBlock, createDesign, createRow } from '../src/schema';
import {
  addLanguage,
  confirmTranslations,
  exportTranslations,
  importTranslations,
  listLanguages,
  localizeDesign,
  removeLanguage,
  setTranslation,
  translationStatus,
} from '../src/api/translations';
import { setContent } from '../src/api/content';
import { contractJsonSchema, dataContract, validateData } from '../src/data/contract';
import { dealSchema } from './fixtures/deal';

function sample() {
  const title = createBlock('text', { html: '<p>Hello {{item.name}}</p>' });
  const btn = createBlock('button', { text: 'Open order', href: '{{item.url}}' });
  const d = createDesign([createRow([1], [[title, btn]])]);
  return { design: { ...d, meta: { ...(d.meta ?? {}), subject: 'Your order {{item.name}}' } }, title, btn };
}

describe('language versions', () => {
  it('adds a language, tracks missing, done and outdated fields', () => {
    const { design, title, btn } = sample();
    let d = addLanguage(design, { language: 'de', name: 'Deutsch' }).design;
    expect(() => addLanguage(d, { language: 'en' })).toThrow(/main language/);
    expect(() => addLanguage(d, { language: 'not a code' })).toThrow(/language code/);
    let s = translationStatus(d, 'de');
    expect(s.missing).toBe(s.total);
    // Token-only links need no translation.
    expect(s.fields.some((f) => f.key === `${btn.id}.href`)).toBe(false);

    d = setTranslation(d, { language: 'de', content: { [`${title.id}.html`]: '<p>Hallo {{item.name}}</p>', 'email.subject': 'Ihre Bestellung {{item.name}}' } }).design;
    s = translationStatus(d, 'de');
    expect(s.fields.find((f) => f.key === `${title.id}.html`)?.state).toBe('done');
    expect(() => setTranslation(d, { language: 'de', content: { nope: 'x' } })).toThrow(/translatable/);

    // Changing the source marks the translation outdated, confirming clears it.
    d = setContent(d, { content: { [`${title.id}.html`]: '<p>Hi {{item.name}}</p>' } }).design;
    expect(translationStatus(d, 'de').fields.find((f) => f.key === `${title.id}.html`)?.state).toBe('outdated');
    d = confirmTranslations(d, { language: 'de', keys: [`${title.id}.html`] }).design;
    expect(translationStatus(d, 'de').outdated).toBe(0);

    const langs = listLanguages(d);
    expect(langs.map((l) => l.code)).toEqual(['en', 'de']);
    expect(langs[1].done).toBeGreaterThan(0);
    expect(removeLanguage(d, { language: 'de' }).design.translations).toBeUndefined();
  });

  it('localizes a design and flips right-to-left languages', async () => {
    const { design, title } = sample();
    let d = addLanguage(design, { language: 'ar' }).design;
    d = setTranslation(d, { language: 'ar', content: { [`${title.id}.html`]: '<p>مرحبا</p>' } }).design;
    const ar = localizeDesign(d, 'ar');
    expect(ar.translations).toBeUndefined();
    expect(ar.body.lang).toBe('ar');
    expect(ar.body.direction).toBe('rtl');
    const html = (await renderEmail(d, { language: 'ar' })).html;
    expect(html).toContain('مرحبا');
    expect(html).toMatch(/dir="rtl"/);
    // Missing translations keep the main text.
    expect(html).toContain('Open order');
  });

  it('exports and imports a translation file', () => {
    const { design, title } = sample();
    const d = addLanguage(design, { language: 'fr' }).design;
    const file = exportTranslations(d, { language: 'fr' });
    expect(file.format).toBe('mailblock-translation');
    const row = file.fields.find((f) => f.key === `${title.id}.html`)!;
    row.text = '<p>Bonjour {{item.name}}</p>';
    file.fields.push({ key: 'gone.html', where: '', hint: '', source: 'x', text: 'y', state: 'missing' });
    const r = importTranslations(d, { file: JSON.stringify(file) });
    expect(r.imported).toBe(1);
    expect(r.skipped).toEqual(['gone.html']);
    expect(translationStatus(r.design, 'fr').done).toBeGreaterThan(0);
    expect(() => importTranslations(d, { file: { nope: 1 } as never })).toThrow(/translation file/);
  });

  it('renderJson renders a language and refuses unknown ones', async () => {
    const { design, title } = sample();
    let d = addLanguage(design, { language: 'de' }).design;
    d = setTranslation(d, { language: 'de', content: { [`${title.id}.html`]: '<p>Hallo</p>' } }).design;
    const r = await renderJson({ design: d, language: 'de' });
    expect(r.html).toContain('Hallo');
    expect(r.html).toContain('lang="de"');
    await expect(renderJson({ design: d, language: 'it' })).rejects.toThrow(/no "it" version/);
  });
});

describe('data contracts', () => {
  it('lists the fields a template needs, with types from the schema', () => {
    const { design } = sample();
    const c = dataContract(design, { schema: dealSchema });
    const name = c.fields.find((f) => f.path === 'item.name')!;
    expect(name.required).toBe(true);
    expect(name.type).toBe('text');
    expect(name.usedIn.length).toBeGreaterThan(1);
    expect(c.fields.find((f) => f.path === 'item.url')?.usedIn[0].as).toBe('link');
  });

  it('applies author overrides and gives a JSON Schema', () => {
    const { design } = sample();
    const d = { ...design, contract: { fields: { 'item.url': { required: false, description: 'Order page', example: 'https://x.test/1' } } } };
    const c = dataContract(d);
    const url = c.fields.find((f) => f.path === 'item.url')!;
    expect(url.required).toBe(false);
    expect(url.description).toBe('Order page');
    const js = contractJsonSchema(c) as any;
    expect(js.properties.item.required).toContain('name');
    expect(js.properties.item.required ?? []).not.toContain('url');
  });

  it('validates data and fails strict renders', async () => {
    const { design } = sample();
    expect(validateData(design, { item: { name: 'A-12', url: 'https://x.test' } }).ok).toBe(true);
    const bad = validateData(design, { item: { name: '  ' } });
    expect(bad.ok).toBe(false);
    expect(bad.issues.map((i) => i.path)).toEqual(expect.arrayContaining(['item.name', 'item.url']));

    const warn = await renderJson({ design, data: { item: { url: 'https://x.test' } } });
    expect(warn.ok).toBe(true);
    expect(warn.dataIssues?.[0].path).toBe('item.name');
    const strict = await renderJson({ design, data: { item: { url: 'https://x.test' } }, checkData: 'strict' });
    expect(strict.ok).toBe(false);
    expect(strict.errors.join(' ')).toMatch(/item.name/);
  });
});

describe('stricter merge tag checks', () => {
  const tagIssues = (html: string, schema = dealSchema) => {
    const b = createBlock('text', { html });
    const issues = checkDesign(createDesign([createRow([1], [[b]])]), { schema }).filter((i) => i.code === 'merge-tag');
    return { b, issues };
  };

  it('measures edit distance', () => {
    expect(editDistance('status', 'stauts')).toBe(2);
    expect(editDistance('a', 'a')).toBe(0);
  });

  it('flags unclosed and malformed tags', () => {
    expect(tagIssues('<p>Hi {{item.name</p>').issues.length).toBeGreaterThan(0);
    expect(tagIssues('<p>Hi {item.name}}</p>').issues.length).toBeGreaterThan(0);
    expect(tagIssues('<p>Hi {{ }}</p>').issues.length).toBeGreaterThan(0);
    expect(tagIssues('<p>Hi {{item.first name}}</p>').issues.length).toBeGreaterThan(0);
    expect(tagIssues('<p>Hi {{item.name}}</p>').issues).toEqual([]);
  });

  it('suggests the field meant and fixes it in place', () => {
    const { issues } = tagIssues('<p>Stage: {{item.stauts}}</p>');
    expect(issues[0].message).toMatch(/status/);
    expect(String(issues[0].fix?.patch?.html)).toContain('{{item.status}}');
    const cased = tagIssues('<p>{{Item.status}}</p>').issues;
    expect(cased[0].fix?.patch?.html).toContain('{{item.status}}');
  });
});

describe('editing in a language', () => {
  it('saves word changes as translations and drops layout changes', async () => {
    const { editInLanguage } = await import('../src/api/translations');
    const { updateBlockProps, removeBlock } = await import('../src/schema');
    const { design, title, btn } = sample();
    const d = addLanguage(design, { language: 'de' }).design;
    const words = editInLanguage(d, 'de', (x) => updateBlockProps(x, btn.id, { text: 'Bestellung öffnen' }));
    expect(words.dropped).toBe(false);
    expect(words.changed).toEqual([`${btn.id}.text`]);
    expect(words.design.rows).toBe(d.rows);
    expect(localizeDesign(words.design, 'de').rows[0].columns[0].blocks[1].props).toMatchObject({ text: 'Bestellung öffnen' });
    const layout = editInLanguage(d, 'de', (x) => removeBlock(x, title.id));
    expect(layout.dropped).toBe(true);
    expect(layout.design).toBe(d);
    const style = editInLanguage(d, 'de', (x) => updateBlockProps(x, btn.id, { text: 'Los', backgroundColor: '#ff0000' }));
    expect(style.dropped).toBe(true);
    expect(style.changed).toEqual([`${btn.id}.text`]);
  });

  it('checkDesign reports missing translations and lost merge tags', () => {
    const { design, title } = sample();
    let d = addLanguage(design, { language: 'de', name: 'Deutsch' }).design;
    d = setTranslation(d, { language: 'de', content: { [`${title.id}.html`]: '<p>Hallo</p>' } }).design;
    const msgs = checkDesign(d).filter((i) => i.code === 'translation').map((i) => i.message);
    expect(msgs.some((m) => /Deutsch: \d+ of \d+ fields? not translated/.test(m))).toBe(true);
    expect(msgs.some((m) => m.includes('{{item.name}}'))).toBe(true);
  });
});

describe('textOnly', () => {
  it('leaves no tag behind, even when tags are nested to dodge one pass', async () => {
    const { textOnly } = await import('../src/api/translations');
    expect(textOnly('<p>Hi <b>there</b></p>')).toBe('Hi there');
    const out = textOnly('<scr<script>ipt>alert(1)</script>');
    expect(out).not.toMatch(/[<>]/);
  });
});
