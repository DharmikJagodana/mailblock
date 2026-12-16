import { describe, expect, it } from 'vitest';
import * as api from '../src/api';
import { addLanguage, setTranslation } from '../src/api/translations';
import {
  buildTag,
  formatDateIn,
  formatNumberIn,
  fromPlainData,
  languageFor,
  readLanguages,
  groupByLanguage,
  localeTag,
  parseFilters,
  replaceTokensText,
  rootScope,
  validateData,
} from '../src/data';
import { checkDesign } from '../src/quality';
import { renderJson } from '../src/render/node';
import { toTemplateData } from '../src/render';

const d15 = new Date('2026-12-15T09:30:00Z');
/** Intl puts no-break and narrow no-break spaces in numbers and dates; compare with plain spaces. */
const sp = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

describe('dates in any locale', () => {
  it('formats styles and patterns with the locale\'s own names', () => {
    expect(formatDateIn(d15, 'long', { locale: 'en-US' })).toBe('December 15, 2026');
    expect(formatDateIn(d15, 'long', { locale: 'de-DE' })).toBe('15. Dezember 2026');
    expect(formatDateIn(d15, 'dd MMMM yyyy', { locale: 'pl-PL' })).toBe('15 grudnia 2026');
    expect(formatDateIn(d15, 'EEEE d MMMM', { locale: 'fr-FR' })).toBe('mardi 15 décembre');
    expect(formatDateIn(d15, 'dd/MM/yyyy')).toBe('15/12/2026');
    expect(formatDateIn(d15, 'iso', { locale: 'ar-EG' })).toBe('2026-12-15');
    expect(formatDateIn(d15, "Do 'of' MMMM", { locale: 'en-GB' })).toBe('15th of December');
    expect(formatDateIn(d15, 'HH:mm z', { timezone: 'Asia/Dubai', locale: 'en-GB' })).toBe('13:30 GST');
    expect(formatDateIn(d15, 'relative', { now: new Date('2026-12-12T00:00:00Z'), locale: 'en' })).toBe('in 3 days');
    expect(formatDateIn(d15, 'relative', { now: new Date('2026-12-16T00:00:00Z'), locale: 'de' })).toBe('gestern');
  });

  it('uses other calendars and digits', () => {
    expect(formatDateIn(d15, 'year', { locale: localeTag('th-TH') })).toContain('2569');
    expect(formatDateIn(d15, 'long', { locale: localeTag('ar-SA', { calendar: 'islamic-umalqura', numbering: 'latn' }) })).toMatch(/1448/);
    expect(formatDateIn(d15, 'd', { locale: localeTag('ar-EG') })).toBe('١٥');
    expect(localeTag('ar-AE-u-nu-latn', { calendar: 'islamic-umalqura' })).toBe('ar-AE-u-nu-latn-ca-islamic-umalqura');
    expect(localeTag('not a locale')).toBe('en-US');
  });
});

describe('numbers in any locale', () => {
  it('formats currency, percent, compact, units and accounting', () => {
    expect(sp(formatNumberIn(1234567.891, { style: 'currency', currency: 'EUR' }, 'de-DE'))).toBe('1.234.567,89 €');
    expect(formatNumberIn(25, { style: 'percent' }, 'en-US')).toBe('25%');
    expect(formatNumberIn(12500, { style: 'compact' }, 'en-US')).toBe('12.5K');
    expect(formatNumberIn(-50, { style: 'accounting', currency: 'USD' }, 'en-US')).toBe('($50.00)');
    expect(formatNumberIn(42, { style: 'unit', unit: 'kilometer', unitDisplay: 'long' }, 'en-US')).toBe('42 kilometers');
    expect(formatNumberIn(1234.5, { decimals: 2 }, 'en-IN')).toBe('1,234.50');
  });
});

describe('formats inside merge tags', () => {
  const data = fromPlainData({
    item: { name: 'Acme', due: '2026-12-15', meeting: '2026-12-15T09:30:00Z', amount: 12500.5, progress: 60, nickname: '' },
  });
  const t = (s: string, extra: object = {}) => replaceTokensText(s, rootScope({ ...data, ...extra }));

  it('parses and builds filters', () => {
    expect(parseFilters(' | date: "long-time", "Asia/Dubai" | default: \'soon\'')).toEqual([
      { name: 'date', args: ['long-time', 'Asia/Dubai'] },
      { name: 'default', args: ['soon'] },
    ]);
    expect(buildTag('item.amount', [{ name: 'currency', args: ['EUR', '0'] }])).toBe('{{item.amount | currency: "EUR", 0}}');
  });

  it('applies date, number, default and case filters in the reader\'s locale', () => {
    expect(t('{{item.due}}')).toBe('15 Dec 2026');
    expect(t('{{item.due | date: "long"}}')).toBe('December 15, 2026');
    expect(t('{{item.due | date: "long"}}', { locale: 'es-ES' })).toBe('15 de diciembre de 2026');
    expect(t('{{item.meeting | date: "HH:mm", "Asia/Kolkata"}}')).toBe('15:00');
    expect(t('{{item.meeting | date: "HH:mm"}}', { timezone: 'America/New_York' })).toBe('04:30');
    expect(t('{{item.amount | currency: "EUR"}}', { locale: 'fr-FR' })).toBe('12 500,50 €');
    expect(t('{{item.amount | currency}}', { currency: 'GBP', locale: 'en-GB' })).toBe('£12,500.50');
    expect(t('{{item.amount | number: 0}}', { locale: 'de-DE' })).toBe('12.501');
    expect(t('{{item.progress | percent}}')).toBe('60%');
    expect(t('{{item.amount | compact}}')).toBe('12.5K');
    expect(t('Hi {{item.nickname | default: "there"}}')).toBe('Hi there');
    expect(t('{{item.missing | default: "friend" | upper}}')).toBe('FRIEND');
    expect(t('{{item.name | upper}}', { locale: 'tr-TR' })).toBe('ACME');
    expect(t('{{unsubscribe_url | date: "long"}}')).toBe('{{unsubscribe_url | date: "long"}}');
  });

  it('marks tags with a default as optional in the data contract', () => {
    let d = api.createDesign().design;
    d = api.addRow(d, { row: { blocks: [[{ type: 'text', props: { html: '<p>Hi {{item.first_name | default: &quot;there&quot;}}, due {{item.due | date: &quot;long&quot;}}</p>' } }]] } }).design;
    const r = validateData(d, fromPlainData({ item: { name: 'x', due: '2026-12-15' } }));
    expect(r.issues.filter((i) => i.level === 'error')).toEqual([]);
  });

  it('checks formats: unknown names, time zones, currencies', () => {
    let d = api.createDesign().design;
    d = api.addRow(d, {
      row: { blocks: [[{ type: 'text', props: { html: '<p>{{item.due | dat: "long"}} {{item.due | date: "long", "Mars/Base"}} {{item.amount | currency: "EURO"}} {{item.due | date: "long"}}</p>' } }]] },
    }).design;
    const msgs = checkDesign(d).filter((i) => i.code === 'merge-tag').map((i) => i.message);
    expect(msgs.some((m) => /unknown format "dat"/.test(m))).toBe(true);
    expect(msgs.some((m) => /Mars\/Base/.test(m))).toBe(true);
    expect(msgs.some((m) => /"EURO"/.test(m))).toBe(true);
    expect(msgs.some((m) => /characters a tag can't hold/.test(m))).toBe(false);
  });
});

describe('recipient locale', () => {
  function design() {
    let d = api.createDesign().design;
    d = api.updateBody(d, { props: { lang: 'en', formats: { locale: 'en-GB', dateFormat: 'long', currency: 'USD' } } }).design;
    const r = api.addRow(d, { row: { blocks: [[{ type: 'text', props: { html: '<p>Hello {{item.name}}, due {{item.due}}, total {{item.amount | currency}}</p>' } }]] } });
    d = r.design;
    const id = d.rows[0].columns[0].blocks[0].id;
    d = addLanguage(d, { language: 'de', name: 'Deutsch' }).design;
    d = setTranslation(d, { language: 'de', content: { [`${id}.html`]: '<p>Hallo {{item.name}}, fällig {{item.due}}, gesamt {{item.amount | currency}}</p>' } }).design;
    d = addLanguage(d, { language: 'pt-BR', name: 'Português' }).design;
    return d;
  }
  const item = { name: 'Dana', due: '2026-12-15', amount: 1250 };

  it('picks the language version that fits a locale', () => {
    const d = design();
    expect(languageFor(d, 'de-AT')).toBe('de');
    expect(languageFor(d, 'pt-BR')).toBe('pt-BR');
    expect(languageFor(d, 'pt-PT')).toBe('pt-BR');
    expect(languageFor(d, 'en-US')).toBe(null);
    expect(languageFor(d, 'ja-JP')).toBe(null);
  });

  it('matches regional varieties, scripts and old codes', () => {
    const d = (codes: string[], main = 'en') => ({ ...api.createDesign().design, body: { ...api.createDesign().design.body, lang: main }, translations: Object.fromEntries(codes.map((c) => [c, { content: {} }])) }) as never;
    expect(languageFor(d(['zh-Hans', 'zh-Hant']), 'zh-TW')).toBe('zh-Hant');
    expect(languageFor(d(['zh-Hans', 'zh-Hant']), 'zh-CN')).toBe('zh-Hans');
    expect(languageFor(d(['zh-Hans']), 'zh-HK')).toBe(null);
    expect(languageFor(d(['pt-BR', 'pt']), 'pt-PT')).toBe('pt');
    expect(languageFor(d(['pt-BR', 'pt-PT']), 'pt-AO')).toBe('pt-PT');
    expect(languageFor(d(['es', 'es-419']), 'es-MX')).toBe('es-419');
    expect(languageFor(d(['es', 'es-419']), 'es-ES')).toBe('es');
    expect(languageFor(d(['en-US'], 'en-GB'), 'en-AU')).toBe(null);
    expect(languageFor(d(['en-GB']), 'en-AU')).toBe('en-GB');
    expect(languageFor(d(['he', 'nb', 'id']), 'iw')).toBe('he');
    expect(languageFor(d(['he', 'nb', 'id']), 'no-NO')).toBe('nb');
    expect(languageFor(d(['he', 'nb', 'id']), 'in')).toBe('id');
    expect(languageFor(d(['sr-Latn']), 'sr-Cyrl-RS')).toBe(null);
    expect(languageFor(d(['de']), 'de-CH-u-nu-latn')).toBe('de');
    expect(languageFor(d(['de']), 'not a locale')).toBe(null);
  });

  it('takes the reader\'s languages in order, as a list or an Accept-Language header', () => {
    const d = (codes: string[]) => ({ ...api.createDesign().design, translations: Object.fromEntries(codes.map((c) => [c, { content: {} }])) }) as never;
    expect(readLanguages('fr-CA,fr;q=0.9, en;q=0.8, *;q=0.1')).toEqual(['fr-CA', 'fr', 'en']);
    expect(readLanguages('en;q=0.5, de')).toEqual(['de', 'en']);
    expect(readLanguages('de;q=0, fr')).toEqual(['fr']);
    expect(languageFor(d(['es', 'de']), 'ca-ES,es;q=0.9,en;q=0.8')).toBe('es');
    expect(languageFor(d(['es', 'de']), ['ja', 'en', 'de'])).toBe(null);
    expect(languageFor(d(['es', 'de']), ['ja', 'ko'])).toBe(null);
  });

  it('groups readers by the version they get', () => {
    const d = design();
    const people = [{ id: 1, recipient: { locale: 'de-AT' } }, { id: 2, recipient: { languages: 'pt-PT,en;q=0.5' } }, { id: 3, recipient: { locale: 'en-US' } }, { id: 4, recipient: { language: 'de' } }, { id: 5 }];
    expect(groupByLanguage(d, people).map((g) => [g.language, g.readers.map((p) => p.id)])).toEqual([
      ['de', [1, 4]],
      ['pt-BR', [2]],
      ['en', [3, 5]],
    ]);
  });

  it('uses the email\'s Formats settings by default', async () => {
    const r = await renderJson({ design: design(), data: { item }, output: { compatibility: false } });
    expect(sp(r.html)).toContain('due 15 December 2026, total US$1,250.00');
    expect(r.language).toBe('en');
    expect(r.locale).toBe('en-GB');
  });

  it('renders for each recipient: their language, locale, currency and time zone', async () => {
    const de = await renderJson({ design: design(), data: { item }, recipient: { locale: 'de-AT', currency: 'EUR' }, output: { compatibility: false } });
    expect(sp(de.html)).toContain('Hallo Dana, fällig 15. Dezember 2026, gesamt € 1.250,00');
    expect(de.language).toBe('de');
    expect(de.html).toMatch(/lang="de"/);
    const us = await renderJson({ design: design(), data: { item, recipient: { locale: 'en-US', dateFormat: 'MM/dd/yyyy' } }, output: { compatibility: false } });
    expect(sp(us.html)).toContain('due 12/15/2026, total $1,250.00');
    const asked = await renderJson({ design: design(), data: { item }, language: 'en', recipient: { locale: 'de-DE' }, output: { compatibility: false } });
    expect(sp(asked.html)).toContain('Hello Dana, due 15. Dezember 2026');
    const header = await renderJson({ design: design(), data: { item }, recipient: { languages: 'ja-JP, de-CH;q=0.8, en;q=0.5' }, output: { compatibility: false } });
    expect(header.language).toBe('de');
    expect(header.locale).toBe('de-CH');
  });

  it('writes Liquid date filters for template output', async () => {
    let d = api.createDesign().design;
    d = api.addRow(d, { row: { blocks: [[{ type: 'text', props: { html: '<p>{{item.due | date: &quot;dd MMM yyyy&quot;}} {{item.name | upper}}</p>' } }]] } }).design;
    const r = await renderJson({ design: d, output: { templateLanguage: 'liquid', compatibility: false } });
    expect(r.html).toContain('{{ item.due_raw | date: "%d %b %Y" }}');
    expect(r.html).toContain('{{ item.name | upcase }}');
    expect(toTemplateData).toBeTypeOf('function');
  });
});

describe('date patterns in every calendar and script', () => {
  const d = new Date('2026-12-15T14:30:00Z');
  it('writes the day, month and quarter the way each locale does', async () => {
    const { formatDateIn } = await import('../src/data/dates');
    expect(formatDateIn(d, 'Do MMMM yyyy', { locale: 'en-US' })).toBe('15th December 2026');
    // Polish takes the month as written in a date, also next to "Do".
    expect(formatDateIn(d, 'Do MMMM yyyy', { locale: 'pl-PL' })).toBe('15 grudnia 2026');
    // The day in the reader's calendar and digits, not the Gregorian 15.
    expect(formatDateIn(d, 'Do MMMM', { locale: 'ar-SA-u-ca-islamic-umalqura' })).toBe('٦ رجب');
    expect(formatDateIn(d, "'Q'Q", { locale: 'ar-EG-u-nu-arab' })).toBe('Q٤');
    // Japanese month names are digits plus 月.
    expect(formatDateIn(d, 'd MMM yyyy', { locale: 'ja-JP' })).toBe('15 12月 2026');
  });
});
