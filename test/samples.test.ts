import { describe, expect, it } from 'vitest';
import { localizeDesign, mirrorDesign } from '../src/api/translations';
import { checkClientSupport } from '../src/compat';
import { createBlock, createDesign, createRow } from '../src/schema/defaults';
import { GMAIL_CLIP_KB } from '../src/render';
import { renderEmail } from '../src/render/node';
import { RTL_SAMPLE_LANGUAGES, SAMPLE_LANGUAGES, SAMPLE_SENTENCES, samples } from './fixtures/samples';

const all = samples();
const cases = all.flatMap((s) => (s.languages ?? SAMPLE_LANGUAGES).map((lang) => [s.name, lang, s] as const));
const isRtl = (lang: string) => RTL_SAMPLE_LANGUAGES.includes(lang);

/** Outlook for Windows' own tables, inside <!--[if mso | IE]> comments. */
const outlookTables = (html: string) => [...html.matchAll(/<!--\[if mso \| IE\]>[\s\S]*?<!\[endif\]-->/g)].flatMap((m) => m[0].match(/<table[^>]*>/g) ?? []);

describe('every sample renders for every language and mail app', () => {
  it.each(cases)('%s in %s', async (_name, lang, s) => {
    const r = await renderEmail(s.design, { data: s.data, customBlocks: s.customBlocks, language: lang === 'en' ? null : lang, now: new Date('2026-12-15T12:00:00Z') });
    const html = r.html;
    expect(r.errors).toEqual([]);
    expect(r.language).toBe(lang === 'en' ? s.design.body.lang || 'en' : lang);

    // The page itself: what Gmail, Outlook, Apple Mail and phones need.
    expect(html.toLowerCase().startsWith('<!doctype html>')).toBe(true);
    expect(html).toMatch(new RegExp(`<html lang="${lang === 'en' ? 'en[^"]*' : lang}" dir="${isRtl(lang) ? 'rtl' : 'ltr'}"`));
    expect(html).toContain('charset=UTF-8');
    expect(html).toContain('name="viewport" content="width=device-width, initial-scale=1"');
    expect(html).toContain('x-apple-disable-message-reformatting');
    expect(html).toContain('<o:PixelsPerInch>96</o:PixelsPerInch>');
    expect(html).toContain('mso-line-height-rule: exactly');
    expect(html).not.toMatch(/<script/i);
    expect(r.sizeKb).toBeLessThan(GMAIL_CLIP_KB);
    for (const img of html.match(/<img[^>]*>/g) ?? []) expect(img, img).toMatch(/\salt="/);
    // Layout tables are marked as such for screen readers.
    const tables = html.match(/<table[^>]*>/g) ?? [];
    expect(tables.filter((t) => !/role="presentation"/.test(t) && !/cellpadding="0" cellspacing="0" width="100%" border="0"/.test(t))).toEqual([]);

    // Subject as the page title, and a preheader Outlook hides too.
    if (typeof s.design.meta?.subject === 'string' && s.design.meta.subject) expect(html).toMatch(/<title>[^<]+<\/title>/);
    if (s.design.body.preheader) {
      const pre = /<body[^>]*>\s*<div style="([^"]*)">([^<]*)/.exec(html);
      expect(pre?.[1]).toContain('display:none');
      expect(pre?.[1]).toContain('mso-hide:all');
      if (lang !== 'en') expect(pre?.[2]).toContain(s.languages ? 'הצעת המחיר' : SAMPLE_SENTENCES[lang].slice(0, 6));
    }

    // Right to left reaches every layer: columns, Outlook's tables and text.
    if (isRtl(lang)) {
      expect(html).not.toContain('direction:ltr');
      for (const t of outlookTables(html)) expect(t, t).toContain('dir="rtl"');
    } else {
      expect(outlookTables(html).filter((t) => t.includes('dir="rtl"'))).toEqual([]);
    }

    // No mail app gets something it breaks on.
    const compat = checkClientSupport(html, s.design);
    expect(compat.issues.filter((i) => i.level === 'error').map((i) => i.feature)).toEqual([]);

    // A plain-text part for clients and filters that read it.
    expect(r.text.trim().length).toBeGreaterThan(20);
  });

  it('countdown labels follow the language unless someone wrote their own', async () => {
    const every = all.find((s) => s.name === 'every-block')!;
    const render = (language: string | null) => renderEmail(every.design, { data: every.data, language, now: new Date('2026-12-15T12:00:00Z') });
    expect((await render(null)).html).toContain('>Days<');
    expect((await render('de')).html).toContain('>Tage<');
    expect((await render('ar')).html).toContain('>أيام<');
  });

  it('keeps left-to-right values in one piece inside right-to-left text', async () => {
    const demo = all.find((s) => s.name === 'demo')!;
    const r = await renderEmail(demo.design, { data: demo.data, language: 'ar' });
    expect(r.html).toMatch(/<span dir="ltr">[^<]*2027[^<]*<\/span>/);
    const en = await renderEmail(demo.design, { data: demo.data });
    expect(en.html).not.toContain('<span dir="ltr">');
  });

  it('writes the whole demo in Hebrew for a Hebrew reader', async () => {
    const demo = all.find((s) => s.name === 'demo-hebrew')!;
    const r = await renderEmail(demo.design, { data: demo.data, language: 'he', now: new Date('2026-12-15T12:00:00Z') });
    expect(r.html).toMatch(/<html lang="he" dir="rtl"/);
    expect(r.html).toContain('<title>הצעת המחיר עבור חידוש החוזה של Acme</title>');
    // Countdown labels, dates and shekel amounts in Hebrew.
    for (const t of ['>ימים<', '>שעות<', '31 דצמ׳ 2026', '05 ינו׳ 2027', '32,000.00', '₪', 'פריט', 'לעיון ולחתימה']) expect(r.html).toContain(t);
    expect(r.html).not.toContain('$');
    // A Hebrew value with a Latin brand name stays in the Hebrew flow (only Latin-only values are set apart).
    expect(r.html).toContain('<strong>חידוש החוזה של Acme</strong>');
    expect(r.text).toContain('שלום, הנה הצעת המחיר עבור חידוש החוזה של Acme');
  });

  it('mirrors a left-to-right layout for a right-to-left version', () => {
    const d = createDesign();
    d.rows = [createRow([1], [[createBlock('text', { align: 'left' }), createBlock('button', { align: 'right', padding: '4px 30px 4px 0px' }), createBlock('heading', { align: 'center' })]])];
    const blocks = (x: typeof d) => x.rows[0].columns[0].blocks.map((b) => [(b.props as { align?: string }).align, (b.props as { padding?: string }).padding]);
    expect(blocks(mirrorDesign(d))).toEqual([['right', blocks(d)[0][1]], ['left', '4px 0px 4px 30px'], ['center', blocks(d)[2][1]]]);
    const ar = localizeDesign({ ...d, translations: { ar: { content: {} } } } as never, 'ar');
    expect(ar.body.direction).toBe('rtl');
    expect(blocks(ar)[0][0]).toBe('right');
    const de = localizeDesign({ ...d, translations: { de: { content: {} } } } as never, 'de');
    expect(blocks(de)[0][0]).toBe('left');
  });
});
