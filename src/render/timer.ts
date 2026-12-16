/** Countdown timer helpers: parse the end time, work out what is left, draw a static countdown. */
import { escapeHtml } from '../data/format';
import type { TimerProps } from '../schema/types';

export interface Remaining {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

/** Minutes a zone is ahead of UTC at a given instant (e.g. Asia/Dubai → 240). */
export function zoneOffsetMinutes(at: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(at);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return Math.round((asUtc - at.getTime()) / 60000);
  } catch {
    return 0;
  }
}

/** Parse "2026-12-31", "2026-12-31T18:00", or a full ISO string. Times without an offset are read in `timeZone`. */
export function parseEnd(endAt: string, timeZone = ''): Date | null {
  const s = String(endAt ?? '').trim();
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (m) {
    const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 23, m[5] ? +m[5] : 59, m[6] ? +m[6] : m[4] ? 0 : 59);
    if (!timeZone) return new Date(utc);
    const guess = new Date(utc);
    return new Date(utc - zoneOffsetMinutes(guess, timeZone) * 60000);
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

export function remaining(end: Date, now: Date = new Date()): Remaining {
  let ms = Math.max(0, end.getTime() - now.getTime());
  const expired = ms <= 0;
  const days = Math.floor(ms / 86400000);
  ms -= days * 86400000;
  const hours = Math.floor(ms / 3600000);
  ms -= hours * 3600000;
  const minutes = Math.floor(ms / 60000);
  ms -= minutes * 60000;
  return { days, hours, minutes, seconds: Math.floor(ms / 1000), expired };
}

const ENGLISH_LABELS = { days: 'Days', hours: 'Hours', minutes: 'Minutes', seconds: 'Seconds' } as const;
const UNIT = { days: 'day', hours: 'hour', minutes: 'minute', seconds: 'second' } as const;

/**
 * The timer's unit labels in the email's language: labels still at their
 * English defaults become the language's own words for days, hours, minutes
 * and seconds (from the runtime's locale data). Labels someone wrote stay.
 */
export function localTimerLabels(labels: TimerProps['labels'], lang: string | undefined): TimerProps['labels'] {
  const code = (lang || 'en').trim();
  if (!code || /^en\b/i.test(code)) return labels;
  const out = { ...labels };
  for (const k of Object.keys(UNIT) as (keyof typeof UNIT)[]) {
    if (out[k] !== ENGLISH_LABELS[k]) continue;
    try {
      const part = new Intl.NumberFormat(code, { style: 'unit', unit: UNIT[k], unitDisplay: 'long' }).formatToParts(5).find((x) => x.type === 'unit')?.value.trim();
      if (part) out[k] = part;
    } catch {
      /* unknown locale: keep the label */
    }
  }
  return out;
}

/** Fill the {placeholders} of a timer image URL. */
export function timerImageUrl(p: TimerProps, end: Date | null): string {
  const enc = encodeURIComponent;
  const labels = [p.showDays ? p.labels.days : '', p.labels.hours, p.labels.minutes, p.showSeconds ? p.labels.seconds : ''].filter(Boolean).join(',');
  return p.imageUrl
    .replace(/\{end\}/g, end ? enc(end.toISOString()) : '')
    .replace(/\{bg\}/g, enc(p.digitBackground.replace('#', '')))
    .replace(/\{color\}/g, enc(p.digitColor.replace('#', '')))
    .replace(/\{labelColor\}/g, enc(p.labelColor.replace('#', '')))
    .replace(/\{fontSize\}/g, String(p.fontSize))
    .replace(/\{labels\}/g, enc(labels));
}

/** A table of digit boxes: the countdown as it stands when the email is rendered. */
export function timerHtml(p: TimerProps, r: Remaining | null): string {
  if (r?.expired) return `<div style="text-align:${p.align};color:${escapeHtml(p.labelColor)};">${escapeHtml(p.expiredText)}</div>`;
  const pad = (n: number | null) => (n === null ? '--' : String(n).padStart(2, '0'));
  const units: [number | null, string][] = [];
  if (p.showDays) units.push([r ? r.days : null, p.labels.days]);
  units.push([r ? (p.showDays ? r.hours : r.days * 24 + r.hours) : null, p.labels.hours]);
  units.push([r ? r.minutes : null, p.labels.minutes]);
  if (p.showSeconds) units.push([r ? r.seconds : null, p.labels.seconds]);
  // Every box is a table cell: Outlook for Windows (Word) only pads, sizes and colours table cells, not divs.
  const bg = escapeHtml(p.digitBackground);
  const labelSize = Math.max(12, Math.round(p.fontSize * 0.4));
  const cells = units
    .map(
      ([n, label]) =>
        `<td class="eb-timer-u" style="padding:0 4px;text-align:center;vertical-align:top;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr><td align="center" bgcolor="${bg}" width="${Math.round(Math.max(1.6, pad(n).length * 0.62) * p.fontSize)}" style="background-color:${bg};color:${escapeHtml(
          p.digitColor
        )};font-size:${p.fontSize}px;font-weight:700;line-height:${p.fontSize}px;mso-line-height-rule:exactly;padding:12px 10px;border-radius:6px;font-variant-numeric:tabular-nums;text-align:center;white-space:nowrap;word-break:normal;">${pad(n)}</td></tr><tr><td align="center" class="eb-timer-l" style="color:${escapeHtml(p.labelColor)};font-size:${labelSize}px;line-height:${Math.round(
          labelSize * 1.3
        )}px;padding-top:6px;text-transform:uppercase;letter-spacing:0.5px;text-align:center;white-space:nowrap;word-break:normal;">${escapeHtml(label)}</td></tr></table></td>`
    )
    .join('');
  const margin = p.align === 'left' ? '0 auto 0 0' : p.align === 'right' ? '0 0 0 auto' : '0 auto';
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${p.align === 'left' || p.align === 'right' ? p.align : 'center'}" style="margin:${margin};border-collapse:separate;"><tr>${cells}</tr></table>`;
}
