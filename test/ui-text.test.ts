import type { Text } from "../src/types/text";
import { describe, expect, it } from 'vitest';
import { EDITOR_MESSAGES } from '../src/editor/messages';
import { BUILT_IN_LOCALES } from '../src/editor/i18n';
import { createTranslator, translateText } from '../src/editor/config';
import { checkDesign } from '../src/quality';
import { validateData, dataContract } from '../src/data';
import { createBlock, createDesign, createRow } from '../src/schema';
import { english } from '../src/text';
import { findHardCoded } from './ui-text';

const catalog = new Set(EDITOR_MESSAGES);

/** Every key in a Text, its nested values included. */
const keysOf = (x: Text): string[] => [x.key, ...Object.values(x.params ?? {}).flatMap((v) => (typeof v === 'object' ? keysOf(v) : []))];

describe('editor text comes from the catalog', () => {
  it('no text in the editor skips t()', () => {
    const bad = findHardCoded();
    expect(bad, `Hard-coded text. Wrap it in t('…') with {placeholders}, or list it in test/ui-text.ts if it is not language:\n${bad.join('\n')}`).toEqual([]);
  });

  it('keys are clean templates', () => {
    const bad = EDITOR_MESSAGES.filter(
      (k) =>
        k !== k.trim() || // stray spaces
        /\s{2}/.test(k) ||
        k.includes('${') || // a template literal leaked in
        /\{\s*\}/.test(k.replace(/\{\{\s*\}\}/g, '')) || // empty placeholder
        /\{[^{}\s]*[^\w{}][^{}\s]*\}(?!\})/.test(k.replace(/\{\{[^{}]*\}\}/g, '')) // placeholder that isn't a name
    );
    expect(bad).toEqual([]);
  });

  it('built-in translations have no stale keys', async () => {
    for (const [code, load] of Object.entries(BUILT_IN_LOCALES)) {
      const stale = Object.keys((await load()).default).filter((k) => !catalog.has(k));
      expect(stale, `${code} has keys the editor no longer uses`).toEqual([]);
    }
  });
});

describe('core text the editor shows', () => {
  // A design that sets off most checks.
  const bad = () => {
    const blocks = [
      createBlock('heading', { html: 'Title', level: 3 }),
      createBlock('heading', { html: 'Skip', level: 1 }),
      createBlock('text', { html: '<p style="color:#eeeeee">Hi {{item.Name}} {item.x}} {{ item.y } {{}} {{a b}} <a href="">here</a> <a href="nope">click here</a></p>', fontSize: 10 }),
      createBlock('image', { src: '', alt: '' }),
      createBlock('image', { src: 'https://x.test/a.png', alt: 'photo.png', href: 'bad link' }),
      createBlock('button', { text: 'Click here', href: '', fontSize: 11, innerPadding: '2px 4px' }),
      createBlock('video', { url: '' }),
      createBlock('timer', { endAt: '' }),
      createBlock('menu', { items: [{ text: 'Home', href: '' }] }),
      createBlock('social', { icons: [{ network: 'facebook', href: 'https://facebook.com/' }] }),
      createBlock('table', { showHeader: false }),
      createBlock('text', { html: '<p>{{item.close_date | date: "long"}} {{item.amount | currency: "XYZ"}} {{item.when | date: "short", "Mars/Base"}} {{item.d | unit}} {{item.q | bogus}}</p>' }),
    ];
    const d = createDesign([createRow([1], [blocks]), createRow([1], [[]])]);
    d.body.lang = 'xx_yy!';
    d.body.fontSize = 11;
    d.body.preheader = '';
    return d;
  };

  it('every check result carries a key the catalog knows', () => {
    const d = bad();
    const issues = [...checkDesign(d, { html: 'x'.repeat(100_000), knownTags: ['item.name'] }), ...checkDesign({ ...d, body: { ...d.body, lang: undefined } })];
    expect(issues.length).toBeGreaterThan(15);
    for (const i of issues) {
      expect(i.text, `no Text for "${i.message}"`).toBeDefined();
      expect(english(i.text!)).toBe(i.message);
      for (const k of keysOf(i.text!)) expect(catalog.has(k), `"${k}" is not in EDITOR_MESSAGES (npm run messages)`).toBe(true);
      if (i.fix) for (const k of keysOf(i.fix.labelText!)) expect(catalog.has(k), `fix "${k}"`).toBe(true);
    }
  });

  it('data problems and places carry keys too', () => {
    const d = createDesign([createRow([1], [[createBlock('text', { html: '<p>{{item.amount}} {{item.email}}</p>' })]])]);
    const contract = dataContract(d);
    for (const f of contract.fields) for (const u of f.usedIn) for (const k of keysOf(u.whereText!)) expect(catalog.has(k), k).toBe(true);
    const { issues } = validateData(d, { item: { amount: '', email: 'nope' } });
    expect(issues.length).toBeGreaterThan(0);
    for (const i of issues) for (const k of keysOf(i.text!)) expect(catalog.has(k), k).toBe(true);
  });

  it('translates nested values', () => {
    const t = createTranslator({ messages: { '{what} is {size}px; aim for at least {min}px so it reads well on phones.': '{what}: {size}px (min. {min}px)', 'Button text': 'Button-Text' } });
    expect(translateText(t, { key: '{what} is {size}px; aim for at least {min}px so it reads well on phones.', params: { what: { key: 'Button text' }, size: 11, min: 14 } })).toBe('Button-Text: 11px (min. 14px)');
  });
});
