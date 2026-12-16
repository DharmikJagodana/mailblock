/**
 * Locale-aware date and number formatting, built on Intl so every language,
 * region, calendar and digit system the runtime knows works.
 *
 * Date formats are either a named style or a pattern:
 * - Styles: short, medium, long, full (the locale's own layouts), iso,
 *   relative ("in 3 days", "yesterday"), time, short-time, medium-time,
 *   long-time, full-time, month-year, day-month, weekday, year.
 * - Patterns: yyyy yy MMMM MMM MM M dd d Do EEEE EEE HH H hh h mm ss a Q z,
 *   with 'quoted text' kept as written. Month and day names, and digits,
 *   come from the locale.
 */

export const DATE_STYLES = [
  'short', 'medium', 'long', 'full', 'iso', 'relative', 'time',
  'short-time', 'medium-time', 'long-time', 'full-time', 'month-year', 'day-month', 'weekday', 'year',
] as const;
export type DateStyle = (typeof DATE_STYLES)[number];
export const isDateStyle = (s: string): s is DateStyle => (DATE_STYLES as readonly string[]).includes(s);

export interface LocaleOptions {
  /** Calendar, e.g. "gregory", "islamic-umalqura", "persian", "hebrew", "buddhist", "japanese". */
  calendar?: string;
  /** Digits, e.g. "latn", "arab", "arabext", "deva", "thai", "beng". */
  numbering?: string;
}

/** A locale tag with calendar and digit extensions added: ("ar-AE", {calendar:"islamic-umalqura"}) → "ar-AE-u-ca-islamic-umalqura". */
export function localeTag(locale = 'en-US', opts: LocaleOptions = {}): string {
  const [base, extStr = ''] = (locale || 'en-US').split(/-u-/i);
  // Read existing Unicode extension keys (ca, nu, ...) so options only override what they name.
  const keys = new Map<string, string>();
  let key = '';
  for (const t of extStr.split('-').filter(Boolean)) {
    if (t.length === 2 && /^[a-z]{2}$/i.test(t)) key = t.toLowerCase(), keys.set(key, '');
    else if (key) keys.set(key, keys.get(key) ? `${keys.get(key)}-${t}` : t);
  }
  if (opts.calendar !== undefined) opts.calendar ? keys.set('ca', opts.calendar) : keys.delete('ca');
  if (opts.numbering !== undefined) opts.numbering ? keys.set('nu', opts.numbering) : keys.delete('nu');
  const ext = [...keys].filter(([, v]) => v).map(([k, v]) => `${k}-${v}`).join('-');
  const tag = ext ? `${base}-u-${ext}` : base;
  return validLocale(tag) ? tag : validLocale(base) ? base : 'en-US';
}

const valid = new Map<string, boolean>();
export function validLocale(tag: string): boolean {
  if (!tag) return false;
  if (!valid.has(tag)) {
    try {
      new Intl.DateTimeFormat(tag);
      valid.set(tag, true);
    } catch {
      valid.set(tag, false);
    }
  }
  return valid.get(tag)!;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function dtf(locale: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = locale + JSON.stringify(opts);
  let f = fmtCache.get(key);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(locale, opts);
    } catch {
      f = new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' });
    }
    fmtCache.set(key, f);
  }
  return f;
}

function part(locale: string, tz: string, d: Date, opts: Intl.DateTimeFormatOptions, type: Intl.DateTimeFormatPartTypes): string {
  return dtf(locale, { timeZone: tz, ...opts }).formatToParts(d).find((p) => p.type === type)?.value ?? '';
}

const pad2 = (s: string) => (/^\d$/.test(s) ? `0${s}` : s);

function ordinal(n: number, locale: string): string {
  if (!locale.toLowerCase().startsWith('en')) return String(n);
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

const TOKENS = /'[^']*'|''|yyyy|yy|MMMM|MMM|MM|M|Do|dd|d|EEEE|EEE|HH|H|hh|h|mm|ss|a|Q|z/g;

/** Format with a pattern of tokens; names and digits follow the locale (and its calendar). */
export function formatPattern(d: Date, pattern: string, timezone = 'UTC', locale = 'en-US'): string {
  const tz = timezone || 'UTC';
  const hasDay = /[dD]/.test(pattern.replace(/'[^']*'/g, ''));
  // A month name taken from a date can be bare digits (Japanese "12" from "12月15日"): then use the month on its own ("12月").
  const monthName = (style: 'long' | 'short') => {
    const inDate = hasDay ? part(locale, tz, d, { day: 'numeric', month: style }, 'month') : '';
    if (inDate && !/^\p{Nd}+$/u.test(inDate)) return inDate;
    const alone = part(locale, tz, d, { month: style }, 'month');
    return /^\p{Nd}+$/u.test(alone) ? dtf(locale, { timeZone: tz, month: style }).format(d) : alone;
  };
  // Numbers the pattern computes (quarter) in the locale's digits; months counted in its calendar.
  const digits = (n: number) => {
    try {
      return new Intl.NumberFormat(locale, { useGrouping: false }).format(n);
    } catch {
      return String(n);
    }
  };
  const latin = localeTag(locale, { numbering: 'latn' });
  return pattern.replace(TOKENS, (t) => {
    if (t === "''") return "'";
    if (t.startsWith("'")) return t.slice(1, -1);
    switch (t) {
      case 'yyyy': return part(locale, tz, d, { year: 'numeric' }, 'year');
      case 'yy': return part(locale, tz, d, { year: '2-digit' }, 'year');
      // With a day next to it, take the month as the language writes it in a date (Polish "grudnia", not "grudzień").
      case 'MMMM': return monthName('long');
      case 'MMM': return monthName('short');
      case 'MM': return pad2(part(locale, tz, d, { month: '2-digit' }, 'month'));
      case 'M': return part(locale, tz, d, { month: 'numeric' }, 'month');
      case 'dd': return pad2(part(locale, tz, d, { day: '2-digit' }, 'day'));
      case 'd': return part(locale, tz, d, { day: 'numeric' }, 'day');
      // English gets "15th"; other languages have no suffix here, so the day as they write it (in their calendar and digits).
      case 'Do': return locale.toLowerCase().startsWith('en') ? ordinal(Number(part(latin, tz, d, { day: 'numeric' }, 'day')), locale) : part(locale, tz, d, { day: 'numeric' }, 'day');
      case 'EEEE': return part(locale, tz, d, { weekday: 'long' }, 'weekday');
      case 'EEE': return part(locale, tz, d, { weekday: 'short' }, 'weekday');
      case 'HH': return pad2(part(locale, tz, d, { hour: '2-digit', hourCycle: 'h23' }, 'hour'));
      case 'H': return part(locale, tz, d, { hour: 'numeric', hourCycle: 'h23' }, 'hour');
      case 'hh': return pad2(part(locale, tz, d, { hour: '2-digit', hourCycle: 'h12' }, 'hour'));
      case 'h': return part(locale, tz, d, { hour: 'numeric', hourCycle: 'h12' }, 'hour');
      case 'mm': return pad2(part(locale, tz, d, { hour: 'numeric', minute: '2-digit' }, 'minute'));
      case 'ss': return pad2(part(locale, tz, d, { hour: 'numeric', minute: 'numeric', second: '2-digit' }, 'second'));
      case 'a': return part(locale, tz, d, { hour: 'numeric', hourCycle: 'h12' }, 'dayPeriod') || (Number(part('en-US', tz, d, { hour: 'numeric', hourCycle: 'h23' }, 'hour')) < 12 ? 'AM' : 'PM');
      case 'Q': {
        const m = Number(part(latin, tz, d, { month: 'numeric' }, 'month'));
        return digits(Math.floor(((Number.isFinite(m) && m > 0 ? m : Number(part('en-US', tz, d, { month: 'numeric' }, 'month'))) - 1) / 3) + 1);
      }
      case 'z': return part(locale, tz, d, { timeZoneName: 'short' }, 'timeZoneName');
      default: return t;
    }
  });
}

/** "in 3 days", "gestern", "منذ ٣ أيام": days, then weeks, months and years, in the locale. */
export function formatRelative(d: Date, now: Date = new Date(), locale = 'en-US'): string {
  const day = (x: Date) => Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
  const days = Math.round((day(d) - day(now)) / 86400000);
  let rtf: Intl.RelativeTimeFormat;
  try {
    rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  } catch {
    rtf = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });
  }
  const a = Math.abs(days);
  if (a < 7) return rtf.format(days, 'day');
  if (a < 30) return rtf.format(Math.round(days / 7), 'week');
  if (a < 365) return rtf.format(Math.round(days / 30.44), 'month');
  return rtf.format(Math.round(days / 365.25), 'year');
}

const STYLE_OPTS: Record<string, Intl.DateTimeFormatOptions> = {
  short: { dateStyle: 'short' },
  medium: { dateStyle: 'medium' },
  long: { dateStyle: 'long' },
  full: { dateStyle: 'full' },
  time: { timeStyle: 'short' },
  'short-time': { dateStyle: 'short', timeStyle: 'short' },
  'medium-time': { dateStyle: 'medium', timeStyle: 'short' },
  'long-time': { dateStyle: 'long', timeStyle: 'short' },
  'full-time': { dateStyle: 'full', timeStyle: 'short' },
  'month-year': { month: 'long', year: 'numeric' },
  'day-month': { day: 'numeric', month: 'long' },
  weekday: { weekday: 'long' },
  year: { year: 'numeric' },
};

/**
 * Format a date with a style name or a pattern. `timezone` applies to values
 * with a time; pass "UTC" for calendar dates so they never shift a day.
 */
export function formatDateIn(d: Date, format: string, opts: { timezone?: string; locale?: string; now?: Date } = {}): string {
  const locale = opts.locale || 'en-US';
  const tz = opts.timezone || 'UTC';
  const f = (format || 'medium').trim();
  if (f === 'relative') return formatRelative(d, opts.now, locale);
  if (f === 'iso') return formatPattern(d, 'yyyy-MM-dd', tz, 'en-US');
  if (STYLE_OPTS[f]) return dtf(locale, { timeZone: tz, ...STYLE_OPTS[f] }).format(d);
  return formatPattern(d, f, tz, locale);
}

export interface NumberSpec {
  style?: 'number' | 'currency' | 'percent' | 'compact' | 'unit' | 'accounting';
  decimals?: number | null;
  currency?: string;
  /** How the currency shows: symbol ($), narrowSymbol, code (USD) or name (US dollars). */
  currencyDisplay?: 'symbol' | 'narrowSymbol' | 'code' | 'name';
  /** For unit: "kilometer", "kilogram", "hour", "percent", "liter"... */
  unit?: string;
  unitDisplay?: 'short' | 'long' | 'narrow';
  grouping?: boolean;
}

/** Numbers in any locale: plain, currency, percent (25 → 25%), compact (1.2K), units, accounting (negatives in brackets). */
export function formatNumberIn(n: number, spec: NumberSpec = {}, locale = 'en-US'): string {
  const style = spec.style ?? 'number';
  const dec = spec.decimals;
  const o: Intl.NumberFormatOptions = { useGrouping: spec.grouping !== false };
  if (dec !== undefined && dec !== null) {
    o.minimumFractionDigits = dec;
    o.maximumFractionDigits = dec;
  }
  let value = n;
  if (style === 'currency' || style === 'accounting') {
    o.style = 'currency';
    o.currency = (spec.currency || 'USD').toUpperCase();
    o.currencyDisplay = spec.currencyDisplay ?? 'symbol';
    if (style === 'accounting') o.currencySign = 'accounting';
  } else if (style === 'percent') {
    o.style = 'percent';
    value = n / 100;
    if (dec === undefined || dec === null) o.maximumFractionDigits = Number.isInteger(n) ? 0 : 1;
  } else if (style === 'compact') {
    o.notation = 'compact';
    o.compactDisplay = 'short';
    if (dec === undefined || dec === null) o.maximumFractionDigits = 1;
  } else if (style === 'unit' && spec.unit) {
    o.style = 'unit';
    o.unit = spec.unit;
    o.unitDisplay = spec.unitDisplay ?? 'short';
  }
  try {
    return new Intl.NumberFormat(locale, o).format(value);
  } catch {
    try {
      return new Intl.NumberFormat('en-US', { ...o, style: o.style === 'unit' ? 'decimal' : o.style }).format(value);
    } catch {
      return String(n);
    }
  }
}

/** Every IANA time zone the runtime knows (falls back to a short list). */
export function timeZones(): string[] {
  const s = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
  try {
    if (s) return ['UTC', ...s('timeZone').filter((z) => z !== 'UTC')];
  } catch {
    /* older runtimes */
  }
  return ['UTC', 'Europe/London', 'Europe/Berlin', 'Europe/Paris', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'];
}

export const CALENDARS: [string, string][] = [
  ['', 'Usual for the language'], ['gregory', 'Gregorian'], ['islamic-umalqura', 'Islamic (Umm al-Qura)'], ['islamic-civil', 'Islamic (civil)'],
  ['persian', 'Persian'], ['hebrew', 'Hebrew'], ['buddhist', 'Buddhist'], ['japanese', 'Japanese'], ['chinese', 'Chinese'], ['indian', 'Indian national'],
  ['ethiopic', 'Ethiopic'], ['coptic', 'Coptic'], ['roc', 'Minguo'], ['dangi', 'Korean (Dangi)'],
];

export const NUMBERINGS: [string, string][] = [
  ['', 'Usual for the language'], ['latn', 'Western (0123)'], ['arab', 'Arabic-Indic (٠١٢٣)'], ['arabext', 'Persian (۰۱۲۳)'],
  ['deva', 'Devanagari (०१२३)'], ['beng', 'Bengali (০১২৩)'], ['thai', 'Thai (๐๑๒๓)'], ['tamldec', 'Tamil (௦௧௨௩)'], ['hanidec', 'Chinese (〇一二三)'],
];
