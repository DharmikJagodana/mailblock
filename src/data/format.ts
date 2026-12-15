/**
 * Turns field values into email-safe HTML. One function per display
 * style; `autoRenderer` picks the right one from the column type. Everything
 * user-provided is escaped; only our own markup (pills, stars, bars) is HTML.
 */
import type { FieldFormat, FieldRenderer } from '../schema/types';
import type { FieldValue, FieldType, PersonRef } from './types';

export interface FormatContext {
  locale?: string;
  timezone?: string;
  dateFormat?: string;
  /** Reference "now" for relative dates (tests pass a fixed date). */
  now?: Date;
}

export interface Formatted {
  /** Email-safe HTML. */
  html: string;
  /** Plain text (subject lines, list templates, sorting). */
  text: string;
  /** Numeric value when the column has one (totals, sorting). */
  number?: number;
  empty: boolean;
}

const EMPTY: Formatted = { html: '', text: '', empty: true };

export function escapeHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Only http(s), mailto, tel and merge-tag links survive. */
export function safeUrl(url: unknown): string {
  const u = String(url ?? '').trim();
  if (!u) return '';
  if (/^\{\{[^}]+\}\}/.test(u)) return u;
  if (/^(https?:|mailto:|tel:)/i.test(u)) return u;
  if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u)) return `https://${u}`;
  return '';
}

export function autoRenderer(type: FieldType): Exclude<FieldRenderer, 'auto'> {
  switch (type) {
    case 'number':
      return 'number';
    case 'date':
    case 'datetime':
    case 'audit':
      return 'date';
    case 'date_range':
      return 'dateRange';
    case 'status':
      return 'pill';
    case 'tags':
      return 'chips';
    case 'people':
      return 'person';
    case 'link':
    case 'email':
    case 'phone':
    case 'files':
      return 'link';
    case 'rating':
      return 'rating';
    case 'progress':
    case 'breakdown':
      return 'progress';
    case 'boolean':
      return 'boolean';
    case 'location':
      return 'address';
    case 'color':
      return 'color';
    default:
      return 'text';
  }
}

export function formatValue(
  cv: FieldValue | undefined | null,
  renderer: FieldRenderer = 'auto',
  format: FieldFormat = {},
  ctx: FormatContext = {}
): Formatted {
  if (!cv) return EMPTY;
  const r = renderer === 'auto' ? autoRenderer(cv.type) : renderer;
  switch (r) {
    case 'number':
      return fmtNumber(cv, format, ctx);
    case 'date':
      return fmtDate(cv, format, ctx);
    case 'dateRange':
      return fmtDateRange(cv, format, ctx);
    case 'pill':
      return fmtPill(cv, format);
    case 'chips':
      return fmtChips(cv, format);
    case 'person':
      return fmtPeople(cv, format);
    case 'link':
      return fmtLink(cv, format);
    case 'rating':
      return fmtRating(cv);
    case 'progress':
      return fmtProgress(cv);
    case 'boolean':
      return fmtBoolean(cv, format);
    case 'image':
      return fmtImage(cv);
    case 'address':
      return fmtText(cv.address ?? cv.text);
    case 'color':
      return fmtColor(cv);
    default:
      return fmtTextValue(cv);
  }
}

function fmtText(s: string | undefined | null): Formatted {
  const t = String(s ?? '');
  if (!t.trim()) return EMPTY;
  return { html: escapeHtml(t).replace(/\r?\n/g, '<br>'), text: t, empty: false };
}

function fmtTextValue(cv: FieldValue): Formatted {
  if (cv.type === 'duration' && typeof cv.durationSeconds === 'number') {
    const h = Math.floor(cv.durationSeconds / 3600);
    const m = Math.floor((cv.durationSeconds % 3600) / 60);
    const t = h ? `${h}h ${m}m` : `${m}m`;
    return { html: escapeHtml(t), text: t, number: cv.durationSeconds / 3600, empty: false };
  }
  if (cv.type === 'lookup' && cv.mirrored?.length) {
    return fmtText(cv.mirrored.map((m) => m.text).filter(Boolean).join(', '));
  }
  if (cv.type === 'time' && typeof cv.hour === 'number') {
    const t = `${String(cv.hour).padStart(2, '0')}:${String(cv.minute ?? 0).padStart(2, '0')}`;
    return { html: t, text: t, empty: false };
  }
  return fmtText(cv.text);
}

function toNumber(cv: FieldValue): number | null {
  if (typeof cv.number === 'number' && isFinite(cv.number)) return cv.number;
  const n = parseFloat(String(cv.text ?? '').replace(/[^0-9.\-]/g, ''));
  return isFinite(n) ? n : null;
}

export function formatNumber(n: number, format: FieldFormat = {}, locale = 'en-US', symbol = '', direction = 'left') {
  const decimals = format.decimals ?? (Number.isInteger(n) ? 0 : 2);
  const opts: Intl.NumberFormatOptions = {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: format.thousands !== false,
  };
  let s: string;
  if (format.currency) {
    try {
      s = new Intl.NumberFormat(locale, { ...opts, style: 'currency', currency: format.currency }).format(n);
    } catch {
      s = `${format.currency} ${new Intl.NumberFormat(locale, opts).format(n)}`;
    }
  } else {
    s = new Intl.NumberFormat(locale, opts).format(n);
    if (symbol) s = direction === 'right' ? `${s}${symbol}` : `${symbol}${s}`;
  }
  return s;
}

function fmtNumber(cv: FieldValue, format: FieldFormat, ctx: FormatContext): Formatted {
  const n = toNumber(cv);
  if (n === null) return fmtText(cv.text);
  const s = formatNumber(n, format, ctx.locale, cv.symbol ?? '', cv.direction ?? 'left');
  return { html: escapeHtml(s), text: s, number: n, empty: false };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Parts of a date in a given IANA time zone (falls back to UTC). */
function partsIn(d: Date, timezone?: string) {
  try {
    const f = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || 'UTC',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      weekday: 'short',
      hourCycle: 'h23',
    });
    const p: Record<string, string> = {};
    f.formatToParts(d).forEach((x) => (p[x.type] = x.value));
    const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
    return { y: +p.year, M: +p.month, d: +p.day, H: +p.hour % 24, m: +p.minute, wd };
  } catch {
    return { y: d.getUTCFullYear(), M: d.getUTCMonth() + 1, d: d.getUTCDate(), H: d.getUTCHours(), m: d.getUTCMinutes(), wd: d.getUTCDay() };
  }
}

/** Tokens: yyyy yy MMMM MMM MM M dd d EEEE EEE HH H mm a hh h */
export function formatDate(d: Date, pattern = 'dd MMM yyyy', timezone?: string): string {
  const p = partsIn(d, timezone);
  const h12 = p.H % 12 || 12;
  const map: Record<string, string> = {
    yyyy: String(p.y),
    yy: String(p.y).slice(-2),
    MMMM: MONTHS[p.M - 1],
    MMM: MONTHS[p.M - 1].slice(0, 3),
    MM: String(p.M).padStart(2, '0'),
    M: String(p.M),
    dd: String(p.d).padStart(2, '0'),
    d: String(p.d),
    EEEE: DAYS[p.wd],
    EEE: DAYS[p.wd]?.slice(0, 3),
    HH: String(p.H).padStart(2, '0'),
    H: String(p.H),
    hh: String(h12).padStart(2, '0'),
    h: String(h12),
    mm: String(p.m).padStart(2, '0'),
    a: p.H < 12 ? 'AM' : 'PM',
  };
  return pattern.replace(/yyyy|yy|MMMM|MMM|MM|M|dd|d|EEEE|EEE|HH|H|hh|h|mm|a|'[^']*'/g, (t) =>
    t.startsWith("'") ? t.slice(1, -1) : map[t] ?? t
  );
}

function parseDateParts(date?: string | null, time?: string | null): Date | null {
  if (!date) return null;
  const iso = time ? `${date}T${time.length === 5 ? `${time}:00` : time}Z` : `${date}T00:00:00Z`;
  const d = new Date(date.includes('T') ? date : iso);
  return isNaN(d.getTime()) ? null : d;
}

export function relativeDate(d: Date, now: Date = new Date()): string {
  const days = Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) -
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

function fmtDate(cv: FieldValue, format: FieldFormat, ctx: FormatContext): Formatted {
  const d = cv.type === 'audit'
    ? (cv.at ? new Date(cv.at) : null)
    : parseDateParts(cv.date ?? (cv.text ? cv.text.slice(0, 10) : null), cv.time);
  if (!d || isNaN(d.getTime())) return fmtText(cv.text);
  const pattern = format.dateFormat || ctx.dateFormat || (cv.time ? 'dd MMM yyyy, HH:mm' : 'dd MMM yyyy');
  // Date-only values are calendar dates: never shift them by time zone.
  const tz = cv.time || cv.at ? format.timezone || ctx.timezone : 'UTC';
  const s = pattern === 'relative' ? relativeDate(d, ctx.now) : formatDate(d, pattern, tz);
  return { html: escapeHtml(s), text: s, number: d.getTime(), empty: false };
}

function fmtDateRange(cv: FieldValue, format: FieldFormat, ctx: FormatContext): Formatted {
  const from = parseDateParts(cv.from ?? null);
  const to = parseDateParts(cv.to ?? null);
  if (!from || !to) return fmtText(cv.text);
  const pattern = format.dateFormat || ctx.dateFormat || 'dd MMM yyyy';
  const sep = format.separator ?? ' – ';
  const s = `${formatDate(from, pattern, 'UTC')}${sep}${formatDate(to, pattern, 'UTC')}`;
  return { html: escapeHtml(s), text: s, number: from.getTime(), empty: false };
}

/** Pick black or white text for a background colour. */
export function contrastText(bg: string): string {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(bg.trim());
  if (!m) return '#ffffff';
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  // WCAG relative luminance; pick whichever of white or near-black reads better.
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const withWhite = 1.05 / (lum + 0.05);
  const withDark = (lum + 0.05) / (0.0056 + 0.05); // #111111
  return withDark > withWhite ? '#111111' : '#ffffff';
}

export function pillHtml(text: string, bg: string): string {
  const fg = contrastText(bg);
  return `<span style="display:inline-block;padding:2px 10px;border-radius:12px;background-color:${escapeHtml(
    bg
  )};color:${fg};font-size:12px;line-height:18px;font-weight:600;white-space:nowrap;">${escapeHtml(text)}</span>`;
}

function fmtPill(cv: FieldValue, format: FieldFormat): Formatted {
  const text = cv.label ?? cv.text;
  if (!String(text ?? '').trim()) return EMPTY;
  const bg = format.pillColor && format.pillColor !== 'auto' ? format.pillColor : cv.color || '#c4c4c4';
  return { html: pillHtml(text, bg), text, empty: false };
}

function listOf(cv: FieldValue): { name: string; color?: string }[] {
  if (cv.tags?.length) return cv.tags.map((t) => ({ name: t.name, color: t.color }));
  if (cv.labels?.length) return cv.labels.map((l) => ({ name: l }));
  if (cv.people?.length) return cv.people.map((p) => ({ name: p.name }));
  return String(cv.text ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((name) => ({ name }));
}

function fmtChips(cv: FieldValue, format: FieldFormat): Formatted {
  const items = listOf(cv);
  if (!items.length) return EMPTY;
  const max = format.maxItems || items.length;
  const shown = items.slice(0, max);
  const more = items.length - shown.length;
  const html =
    shown.map((i) => pillHtml(i.name, i.color || '#e6e9ef')).join(' ') + (more > 0 ? ` <span>+${more}</span>` : '');
  return { html, text: items.map((i) => i.name).join(format.separator ?? ', '), empty: false };
}

function fmtPeople(cv: FieldValue, format: FieldFormat): Formatted {
  const people: PersonRef[] = cv.people?.length ? cv.people : cv.by ? [cv.by] : [];
  if (!people.length) return fmtText(cv.text);
  const max = format.maxItems || people.length;
  const names = people.slice(0, max).map((p) => p.name);
  const more = people.length - names.length;
  const text = names.join(format.separator ?? ', ') + (more > 0 ? ` +${more}` : '');
  return { html: escapeHtml(text), text, empty: false };
}

function fmtLink(cv: FieldValue, format: FieldFormat): Formatted {
  let href = '';
  let label = '';
  if (cv.type === 'email') {
    const e = cv.email || cv.text;
    href = e ? `mailto:${e}` : '';
    label = cv.urlText || e;
  } else if (cv.type === 'phone') {
    const p = cv.phone || cv.text;
    href = p ? `tel:${p.replace(/[^+0-9]/g, '')}` : '';
    label = p;
  } else if (cv.type === 'files' && cv.files?.length) {
    const html = cv.files
      .map((f) => `<a href="${escapeHtml(safeUrl(f.url))}" target="_blank">${escapeHtml(f.name)}</a>`)
      .join('<br>');
    return { html, text: cv.files.map((f) => f.name).join(', '), empty: false };
  } else {
    href = cv.url || cv.text;
    label = cv.urlText || cv.url || cv.text;
  }
  const url = safeUrl(href);
  if (!url) return fmtText(label);
  const text = format.linkText || label || url;
  return { html: `<a href="${escapeHtml(url)}" target="_blank">${escapeHtml(text)}</a>`, text, empty: false };
}

function fmtRating(cv: FieldValue): Formatted {
  const n = cv.rating ?? toNumber(cv);
  if (n === null || n === undefined) return EMPTY;
  const max = 5;
  const v = Math.max(0, Math.min(max, Math.round(n)));
  const html = `<span style="color:#fdab3d;letter-spacing:1px;">${'★'.repeat(v)}</span><span style="color:#d0d4e4;letter-spacing:1px;">${'★'.repeat(max - v)}</span>`;
  return { html, text: `${v}/${max}`, number: v, empty: false };
}

/** Progress bar built from a table, so it renders in Outlook too. */
export function progressBarHtml(percent: number, color = '#00c875', track = '#e6e9ef'): string {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  const filled = p > 0 ? `<td width="${p}%" style="background-color:${color};height:8px;font-size:0;line-height:0;">&nbsp;</td>` : '';
  const rest = p < 100 ? `<td style="background-color:${track};height:8px;font-size:0;line-height:0;">&nbsp;</td>` : '';
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:200px;border-collapse:collapse;display:inline-table;vertical-align:middle;"><tr>${filled}${rest}</tr></table> <span style="font-size:12px;">${p}%</span>`;
}

function fmtProgress(cv: FieldValue): Formatted {
  if (cv.parts?.length) {
    const total = cv.parts.reduce((s, p) => s + p.count, 0) || 1;
    const cells = cv.parts
      .filter((p) => p.count > 0)
      .map((p) => `<td width="${Math.round((p.count / total) * 100)}%" style="background-color:${escapeHtml(p.color || '#c4c4c4')};height:8px;font-size:0;line-height:0;">&nbsp;</td>`)
      .join('');
    const done = cv.parts.find((p) => /done/i.test(p.label));
    const pct = done ? Math.round((done.count / total) * 100) : 0;
    return {
      html: `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:200px;border-collapse:collapse;"><tr>${cells}</tr></table>`,
      text: `${pct}%`,
      number: pct,
      empty: false,
    };
  }
  const n = cv.percent ?? toNumber(cv);
  if (n === null || n === undefined) return EMPTY;
  return { html: progressBarHtml(n), text: `${Math.round(n)}%`, number: n, empty: false };
}

function fmtBoolean(cv: FieldValue, format: FieldFormat): Formatted {
  const v = cv.checked ?? (cv.text === 'v' || cv.text === 'true');
  const text = v ? format.trueText ?? '✔' : format.falseText ?? '✘';
  return { html: escapeHtml(text), text, number: v ? 1 : 0, empty: false };
}

function fmtImage(cv: FieldValue): Formatted {
  const f = cv.files?.find((x) => x.isImage !== false && /\.(png|jpe?g|gif|webp)(\?|$)/i.test(x.url)) ?? cv.files?.[0];
  const url = safeUrl(f?.url ?? cv.url);
  if (!url) return EMPTY;
  return {
    html: `<img src="${escapeHtml(url)}" alt="${escapeHtml(f?.name ?? '')}" style="max-width:100%;height:auto;border:0;display:block;">`,
    text: f?.name ?? url,
    empty: false,
  };
}

function fmtColor(cv: FieldValue): Formatted {
  const c = cv.color || cv.text;
  if (!c) return EMPTY;
  return {
    html: `<span style="display:inline-block;width:14px;height:14px;border-radius:3px;background-color:${escapeHtml(c)};vertical-align:middle;"></span> ${escapeHtml(c)}`,
    text: c,
    empty: false,
  };
}
