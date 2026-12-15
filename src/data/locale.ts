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
  /** Language version to send ("de"). Default: picked from the locale. */
  language?: string;
}

const KEYS = ['locale', 'timezone', 'calendar', 'numbering', 'currency', 'dateFormat'] as const;

const base = (tag: string | undefined) => (tag ?? '').split(/[-_]/)[0].toLowerCase();

/** The recipient settings in the data (data.recipient), if any. */
export function dataRecipient(data: RenderData | null | undefined): RecipientLocale | undefined {
  const r = data?.recipient;
  return r && typeof r === 'object' ? (r as RecipientLocale) : undefined;
}

/**
 * The language version that fits a locale: the exact version ("pt-BR"), else
 * one with the same base language ("pt"), else null (the main language).
 */
export function languageFor(design: EmailDesign, locale: string | undefined | null): string | null {
  if (!locale) return null;
  const want = locale.split(/-u-/i)[0].replace(/_/g, '-').toLowerCase();
  const codes = Object.keys(design.translations ?? {});
  const main = (design.body.lang || 'en').toLowerCase();
  const exact = codes.find((c) => c.toLowerCase() === want);
  if (exact) return exact;
  if (base(main) === base(want)) return null;
  return codes.find((c) => base(c) === base(want)) ?? null;
}

/** Merge recipient settings over the data's own (recipient wins). */
export function withRecipient(data: RenderData, recipient: RecipientLocale | null | undefined): RenderData {
  const r = { ...dataRecipient(data), ...(recipient ?? {}) };
  const out: RenderData = { ...data };
  for (const k of KEYS) if (typeof r[k] === 'string' && r[k]) (out as unknown as Record<string, string>)[k] = r[k]!;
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
  if (r.language) return design.translations?.[r.language] ? r.language : languageFor(design, r.language);
  return languageFor(design, r.locale || data?.locale);
}
