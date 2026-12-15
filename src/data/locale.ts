/**
 * Per-recipient locale: each reader gets dates, numbers and (when the email
 * has one) the language version that fit them.
 *
 * What wins, for each setting:
 *   1. the recipient (render option `recipient`, or `recipient` in the data)
 *   2. the data's own locale, timezone, calendar, numbering, currency, dateFormat
 *   3. the email's Formats settings (body.formats); a language version keeps their locale only when it is for its language
 *   4. the language rendered (body.lang), then "en-US"
 */
import type { BodyProps, EmailDesign } from '../schema/types';
import type { RenderData } from './types';
import { validLocale } from './dates';

export interface RecipientLocale {
  /** BCP 47 locale: "de-DE", "ar-AE", "en-IN", "ja-JP". Drives date and number formats, and picks the language version. */
  locale?: string;
  /** IANA time zone: "Europe/Berlin", "Asia/Dubai". */
  timezone?: string;
  /** "gregory", "islamic-umalqura", "persian", "hebrew", "buddhist", "japanese"... */
  calendar?: string;
  /** Digits: "latn", "arab", "arabext", "deva", "thai"... */
  numbering?: string;
  /** Currency used when a currency format names none: "EUR". */
  currency?: string;
  /** Date format for this reader: a style ("long") or a pattern ("dd/MM/yyyy"). */
  dateFormat?: string;
  /** Language version to send ("de"). Default: picked from languages, then locale. */
  language?: string;
  /**
   * Languages the reader reads, best first: a list (["fr-CA", "fr", "en"],
   * e.g. navigator.languages) or an Accept-Language header
   * ("fr-CA,fr;q=0.9,en;q=0.8"). The first one the email has a version for
   * wins. Without a locale, the first one also sets date and number formats.
   */
  languages?: string[] | string;
}

const KEYS = ['locale', 'timezone', 'calendar', 'numbering', 'currency', 'dateFormat'] as const;

const base = (tag: string | undefined) => (tag ?? '').split(/[-_]/)[0].toLowerCase();

/** The recipient settings in the data (data.recipient), if any. */
export function dataRecipient(data: RenderData | null | undefined): RecipientLocale | undefined {
  const r = data?.recipient;
  return r && typeof r === 'object' ? (r as RecipientLocale) : undefined;
}

/** Old or alternative codes that mean the same language as another code. */
const ALIASES: Record<string, string> = { iw: 'he', in: 'id', ji: 'yi', jw: 'jv', mo: 'ro', tl: 'fil', no: 'nb', sh: 'sr-Latn' };

/** Regions whose Spanish is Latin American (CLDR's es-419). */
const LATAM = new Set(['419', 'AR', 'BO', 'BR', 'BZ', 'CL', 'CO', 'CR', 'CU', 'DO', 'EC', 'GT', 'HN', 'MX', 'NI', 'PA', 'PE', 'PR', 'PY', 'SV', 'US', 'UY', 'VE']);
/** Regions whose English follows US spelling; the rest of the world reads en-GB (CLDR's en-001). */
const EN_US = new Set(['US', 'PR', 'AS', 'GU', 'MP', 'UM', 'VI', 'PH', 'MH', 'FM', 'PW']);

interface Tag {
  tag: string;
  language: string;
  script: string;
  /** The region as written (not guessed): "BR" in pt-BR, "" in pt. */
  region: string;
}

function parseTag(raw: string): Tag | null {
  const t = raw.split(/-u-/i)[0].replace(/_/g, '-').trim();
  if (!t || t === '*') return null;
  try {
    const parts = t.split('-');
    const alias = ALIASES[parts[0].toLowerCase()];
    const tag = alias ? [alias, ...parts.slice(1)].join('-') : t;
    const loc = new Intl.Locale(tag);
    const max = loc.maximize();
    return { tag: t, language: loc.language === 'no' ? 'nb' : loc.language, script: max.script ?? '', region: loc.region ?? '' };
  } catch {
    return null;
  }
}

/** The regional variety a region reads when its own isn't there: pt-AO reads pt-PT, es-MX reads es-419, en-AU reads en-GB. */
function family(t: Tag): string {
  if (!t.region) return '';
  if (t.language === 'pt') return t.region === 'BR' ? 'BR' : 'PT';
  if (t.language === 'es') return LATAM.has(t.region) ? '419' : 'ES';
  if (t.language === 'en') return EN_US.has(t.region) ? 'US' : 'GB';
  return t.region;
}

/** How well a version fits a reader: 0 means it doesn't (another language or script). */
function fit(want: Tag, have: Tag): number {
  if (want.language !== have.language || want.script !== have.script) return 0;
  if (have.tag.toLowerCase() === want.tag.toLowerCase()) return 5;
  if (want.region && have.region === want.region) return 4;
  if (want.region && have.region && family(have) === family(want)) return 3;
  if (!have.region) return 2;
  if (!want.region && family(have) === family({ ...want, region: new Intl.Locale(want.tag).maximize().region ?? '' })) return 1.5;
  return 1;
}

/**
 * Read a list of languages: an array, or an Accept-Language header
 * ("fr-CA,fr;q=0.9,en;q=0.8"), best first. Entries with q=0 and "*" are left out.
 */
export function readLanguages(input: string[] | string | null | undefined): string[] {
  if (!input) return [];
  if (Array.isArray(input)) return input.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim());
  return input
    .split(',')
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.map((p) => /^\s*q\s*=\s*([\d.]+)\s*$/i.exec(p)?.[1]).find(Boolean);
      return { tag: tag.trim(), q: q === undefined ? 1 : Number(q), i };
    })
    .filter((x) => x.tag && x.tag !== '*' && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i)
    .map((x) => x.tag);
}

/**
 * The language version that fits a reader. Give one locale ("pt-BR") or the
 * reader's languages best first (a list or an Accept-Language header): the
 * first language the email has in any form wins. Within a language the
 * closest version is picked: the exact tag, the same region, the same
 * regional variety (pt-AO reads pt-PT, es-MX reads es-419, en-AU reads
 * en-GB), then the plain language. Scripts must match: zh-TW gets zh-Hant,
 * never zh-Hans. Null means the main language fits best, or nothing fits.
 */
export function languageFor(design: EmailDesign, locales: string | string[] | undefined | null): string | null {
  const wanted = (Array.isArray(locales) ? locales : readLanguages(locales)).map(parseTag).filter((x): x is Tag => !!x);
  if (!wanted.length) return null;
  const main = parseTag(design.body.lang || 'en');
  const versions = Object.keys(design.translations ?? {})
    .map((code) => ({ code, tag: parseTag(code) }))
    .filter((v): v is { code: string; tag: Tag } => !!v.tag);
  for (const want of wanted) {
    let best: string | null = null;
    let score = main ? fit(want, main) : 0;
    for (const v of versions) {
      const s = fit(want, v.tag);
      if (s > score) [best, score] = [v.code, s];
    }
    if (score > 0) return best;
  }
  return null;
}

/**
 * Merge recipient settings over the data's own (recipient wins). Without a
 * locale, the reader's languages set it: the first in the language rendered
 * (so a "ja, de-CH" reader of the German version gets de-CH formats).
 */
export function withRecipient(data: RenderData, recipient: RecipientLocale | null | undefined, rendered?: string | null): RenderData {
  const r = { ...dataRecipient(data), ...(recipient ?? {}) };
  const out: RenderData = { ...data };
  for (const k of KEYS) if (typeof r[k] === 'string' && r[k]) (out as unknown as Record<string, string>)[k] = r[k]!;
  if (!r.locale) {
    // No locale: the reader's first language formats dates and numbers.
    const list = readLanguages(r.languages).filter((x) => validLocale(x.split(/-u-/i)[0]));
    const want = rendered ? parseTag(rendered) : null;
    const first = (want && list.find((x) => { const t = parseTag(x); return t && t.language === want.language && t.script === want.script; })) || (data.locale ? undefined : list[0]);
    if (first) out.locale = first;
  }
  return out;
}

/**
 * Fill the data's format settings from the email's Formats settings and
 * language, keeping anything the data (or recipient) already set.
 */
export function withEmailFormats(data: RenderData, body: Pick<BodyProps, 'lang' | 'formats'>): RenderData {
  const f = body.formats ?? {};
  const lang = body.lang?.trim();
  // (Language versions drop a format locale that isn't for their language; see localizeDesign.)
  const locale = data.locale || f.locale || lang;
  return {
    ...data,
    ...(locale && validLocale(locale.split(/-u-/i)[0]) ? { locale } : {}),
    ...(!data.timezone && f.timezone ? { timezone: f.timezone } : {}),
    ...(!data.calendar && f.calendar ? { calendar: f.calendar } : {}),
    ...(!data.numbering && f.numbering ? { numbering: f.numbering } : {}),
    ...(!data.currency && f.currency ? { currency: f.currency } : {}),
    ...(!data.dateFormat && f.dateFormat ? { dateFormat: f.dateFormat } : {}),
  };
}

/**
 * Which language version to render: the one asked for, else the recipient's
 * language, else the version that fits the recipient's (or data's) locale.
 * Null means the main language.
 */
export function pickLanguage(design: EmailDesign, asked: string | null | undefined, data: RenderData | null | undefined, recipient?: RecipientLocale | null): string | null {
  if (asked) return asked;
  const r = { ...dataRecipient(data), ...(recipient ?? {}) };
  if (r.language && design.translations?.[r.language]) return r.language;
  const list = [...(r.language ? [r.language] : []), ...readLanguages(r.languages), ...(r.locale ? [r.locale] : []), ...(data?.locale ? [data.locale] : [])];
  return languageFor(design, list);
}

/**
 * Group readers by the language version each gets, so a send renders each
 * version once. `reader` reads the locale settings from an item (default:
 * the item itself, or its `recipient`). Groups come in the order first seen;
 * the main language is named by its code (body.lang, else "en").
 */
export function groupByLanguage<R>(design: EmailDesign, readers: R[], reader?: (item: R) => RecipientLocale | null | undefined): { language: string; readers: R[] }[] {
  const main = design.body.lang || 'en';
  const read = reader ?? ((x: R) => ((x as { recipient?: RecipientLocale })?.recipient ?? (x as RecipientLocale)));
  const groups = new Map<string, R[]>();
  for (const item of readers) {
    const language = pickLanguage(design, null, null, read(item) ?? null) ?? main;
    groups.set(language, [...(groups.get(language) ?? []), item]);
  }
  return [...groups].map(([language, readers]) => ({ language, readers }));
}
