import type { FieldType, FieldValue, FormatContext, Formatted, PersonRef } from "../types/data";
import type { FieldFormat } from "../types/design";
import { formatDateIn, formatNumberIn, formatRelative, localeTag } from './dates';
import { FieldRenderer, KnownFieldType, NumberStyle, FormatKind } from "../types/enums";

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

const IMAGE_DATA = /^data:image\/(?:png|jpe?g|gif|webp);base64,/i;
/** An image stored in the design itself, as an upload handler without a server returns it. */
export function isImageData(url: unknown): boolean {
  const u = String(url ?? '').trim();
  const head = IMAGE_DATA.exec(u)?.[0];
  return !!head && !/[^a-z0-9+/=]/i.test(u.slice(head.length));
}

/** Like safeUrl, for the address of a picture. SVG data is refused, because it can hold scripts. */
export function safeImageUrl(url: unknown): string {
  return isImageData(url) ? String(url).trim() : safeUrl(url);
}

export function autoRenderer(type: FieldType): Exclude<FieldRenderer, 'auto'> {
  switch (type) {
    case KnownFieldType.Number:
      return FormatKind.Number;
    case KnownFieldType.Date:
    case KnownFieldType.Datetime:
    case KnownFieldType.Audit:
      return FormatKind.Date;
    case KnownFieldType.DateRange:
      return FieldRenderer.DateRange;
    case KnownFieldType.Status:
      return FieldRenderer.Pill;
    case KnownFieldType.Tags:
      return FieldRenderer.Chips;
    case KnownFieldType.People:
      return FieldRenderer.Person;
    case KnownFieldType.Link:
    case KnownFieldType.Email:
    case KnownFieldType.Phone:
    case KnownFieldType.Files:
      return FieldRenderer.Link;
    case KnownFieldType.Rating:
      return FieldRenderer.Rating;
    case KnownFieldType.Progress:
    case KnownFieldType.Breakdown:
      return FieldRenderer.Progress;
    case KnownFieldType.Boolean:
      return FieldRenderer.Boolean;
    case KnownFieldType.Location:
      return FieldRenderer.Address;
    case KnownFieldType.Color:
      return FieldRenderer.Color;
    default:
      return FormatKind.Text;
  }
}

export function formatValue(
  cv: FieldValue | undefined | null,
  renderer: FieldRenderer = FieldRenderer.Auto,
  format: FieldFormat = {},
  ctx: FormatContext = {}
): Formatted {
  if (!cv) return EMPTY;
  const r = renderer === FieldRenderer.Auto ? autoRenderer(cv.type) : renderer;
  switch (r) {
    case FormatKind.Number:
      return fmtNumber(cv, format, ctx);
    case FormatKind.Date:
      return fmtDate(cv, format, ctx);
    case FieldRenderer.DateRange:
      return fmtDateRange(cv, format, ctx);
    case FieldRenderer.Pill:
      return fmtPill(cv, format);
    case FieldRenderer.Chips:
      return fmtChips(cv, format);
    case FieldRenderer.Person:
      return fmtPeople(cv, format);
    case FieldRenderer.Link:
      return fmtLink(cv, format);
    case FieldRenderer.Rating:
      return fmtRating(cv);
    case FieldRenderer.Progress:
      return fmtProgress(cv);
    case FieldRenderer.Boolean:
      return fmtBoolean(cv, format);
    case FieldRenderer.Image:
      return fmtImage(cv);
    case FieldRenderer.Address:
      return fmtText(cv.address ?? cv.text);
    case FieldRenderer.Color:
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
  if (cv.type === KnownFieldType.Duration && typeof cv.durationSeconds === 'number') {
    const h = Math.floor(cv.durationSeconds / 3600);
    const m = Math.floor((cv.durationSeconds % 3600) / 60);
    const t = h ? `${h}h ${m}m` : `${m}m`;
    return { html: escapeHtml(t), text: t, number: cv.durationSeconds / 3600, empty: false };
  }
  if (cv.type === KnownFieldType.Lookup && cv.mirrored?.length) {
    return fmtText(cv.mirrored.map((m) => m.text).filter(Boolean).join(', '));
  }
  if (cv.type === KnownFieldType.Time && typeof cv.hour === 'number') {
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

/** The full locale tag for a context: locale plus calendar and digit extensions. */
export function contextLocale(ctx: FormatContext = {}): string {
  return localeTag(ctx.locale || 'en-US', { calendar: ctx.calendar, numbering: ctx.numbering });
}

export function formatNumber(n: number, format: FieldFormat = {}, locale = 'en-US', symbol = '', direction = 'left', defaultCurrency?: string) {
  const style = format.numberStyle ?? (format.currency ? NumberStyle.Currency : NumberStyle.Number);
  const decimals =
    format.decimals ?? (style === NumberStyle.Number || style === 'unit' ? (Number.isInteger(n) ? 0 : 2) : undefined);
  const s = formatNumberIn(
    n,
    { style, decimals, currency: format.currency || defaultCurrency, unit: format.unit, grouping: format.thousands !== false },
    locale
  );
  if (style === NumberStyle.Number && symbol) return direction === 'right' ? `${s}${symbol}` : `${symbol}${s}`;
  return s;
}

function fmtNumber(cv: FieldValue, format: FieldFormat, ctx: FormatContext): Formatted {
  const n = toNumber(cv);
  if (n === null) return fmtText(cv.text);
  const s = formatNumber(n, format, contextLocale(ctx), cv.symbol ?? '', cv.direction ?? 'left', ctx.currency);
  return { html: escapeHtml(s), text: s, number: n, empty: false };
}

/**
 * Format a date with a style ("long", "relative"...) or a pattern
 * ("dd MMM yyyy"). Month and day names follow the locale.
 */
export function formatDate(d: Date, pattern = 'dd MMM yyyy', timezone?: string, locale = 'en-US', now?: Date): string {
  return formatDateIn(d, pattern, { timezone, locale, now });
}

export function parseDateParts(date?: string | null, time?: string | null): Date | null {
  if (!date) return null;
  const iso = time ? `${date}T${time.length === 5 ? `${time}:00` : time}Z` : `${date}T00:00:00Z`;
  const d = new Date(date.includes('T') ? date : iso);
  return isNaN(d.getTime()) ? null : d;
}

export function relativeDate(d: Date, now: Date = new Date(), locale = 'en-US'): string {
  return formatRelative(d, now, locale);
}

/** A field value as a Date, and whether it carries a time (so time zones apply). */
export function valueDate(cv: FieldValue): { date: Date; hasTime: boolean } | null {
  if (cv.type === KnownFieldType.Audit) {
    const d = cv.at ? new Date(cv.at) : null;
    return d && !isNaN(d.getTime()) ? { date: d, hasTime: true } : null;
  }
  const raw = cv.date ?? (cv.text ? cv.text.trim() : null);
  if (!raw) return null;
  const d = parseDateParts(raw.slice(0, 10), cv.time);
  return d ? { date: d, hasTime: !!cv.time } : null;
}

function fmtDate(cv: FieldValue, format: FieldFormat, ctx: FormatContext): Formatted {
  const v = valueDate(cv);
  if (!v) return fmtText(cv.text);
  const { date: d, hasTime } = v;
  const pattern = format.dateFormat || ctx.dateFormat || (hasTime && cv.type !== KnownFieldType.Audit ? 'dd MMM yyyy, HH:mm' : 'dd MMM yyyy');
  // Date-only values are calendar dates: never shift them by time zone.
  const tz = hasTime ? format.timezone || ctx.timezone : 'UTC';
  const s = formatDate(d, pattern, tz, contextLocale(ctx), ctx.now);
  return { html: escapeHtml(s), text: s, number: d.getTime(), empty: false };
}

function fmtDateRange(cv: FieldValue, format: FieldFormat, ctx: FormatContext): Formatted {
  const from = parseDateParts(cv.from ?? null);
  const to = parseDateParts(cv.to ?? null);
  if (!from || !to) return fmtText(cv.text);
  const pattern = format.dateFormat || ctx.dateFormat || 'dd MMM yyyy';
  const sep = format.separator ?? ' – ';
  const loc = contextLocale(ctx);
  const s = `${formatDate(from, pattern, 'UTC', loc, ctx.now)}${sep}${formatDate(to, pattern, 'UTC', loc, ctx.now)}`;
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
  )};color:${fg};font-size:12px;line-height:18px;font-weight:600;white-space:nowrap;max-width:100%;box-sizing:border-box;overflow:hidden;text-overflow:ellipsis;vertical-align:top;">${escapeHtml(text)}</span>`;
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
  if (cv.type === KnownFieldType.Email) {
    const e = cv.email || cv.text;
    href = e ? `mailto:${e}` : '';
    label = cv.urlText || e;
  } else if (cv.type === KnownFieldType.Phone) {
    const p = cv.phone || cv.text;
    href = p ? `tel:${p.replace(/[^+0-9]/g, '')}` : '';
    label = p;
  } else if (cv.type === KnownFieldType.Files && cv.files?.length) {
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
  // Filled and empty stars both readable (3:1 or more) on light and dark backgrounds; screen readers hear "4/5".
  const html = `<span role="img" aria-label="${v}/${max}"><span style="color:#b76e00;letter-spacing:1px;">${'★'.repeat(v)}</span><span style="color:#8a919e;letter-spacing:1px;">${'☆'.repeat(max - v)}</span></span>`;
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
