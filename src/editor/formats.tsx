/**
 * Format pickers: how a date or number shows, with live previews in the
 * email's own locale. Used by merge tag chips, the Field block and the
 * email's Formats settings.
 */
import type { EmailFormats, NumberSpec, TagFilter, Translate } from '../types';
import React, { useContext, useMemo, useState } from 'react';
import { EditorContext } from './context';
import { useT } from './config';
import { Field, Select, Segmented, TextInput } from './controls';
import { CurrencyInput, LocaleInput, TimeZoneInput } from './inputs';
import { CALENDARS, NUMBERINGS, formatDateIn, formatNumberIn, isDateStyle, localeTag } from '../data/dates';
import { NumberStyle, FormatKind } from '../types/enums';

/** The locale, time zone and defaults the editor previews with. */
export function useFormatLocale(): { locale: string; timezone: string; dateFormat?: string; currency?: string } {
  const ctx = useContext(EditorContext);
  const b = ctx?.design.body;
  const f = b?.formats ?? {};
  return { locale: localeTag(f.locale || b?.lang?.trim() || 'en-US', { calendar: f.calendar, numbering: f.numbering }), timezone: f.timezone || 'UTC', dateFormat: f.dateFormat, currency: f.currency };
}

const SAMPLE_DATE = () => {
  const d = new Date();
  d.setUTCHours(14, 30, 0, 0);
  return d;
};

/** Units for the unit format, by their CLDR name. */
const UNIT_LABELS: Record<string, string> = { kilometer: 'kilometres', mile: 'miles', meter: 'metres', kilogram: 'kilograms', pound: 'pounds', liter: 'litres', hour: 'hours', minute: 'minutes', day: 'days', gigabyte: 'gigabytes', celsius: 'degrees Celsius', fahrenheit: 'degrees Fahrenheit' };

/** Date formats offered in pickers: [value, label]. */
export const DATE_PRESETS: [string, string][] = [
  ['short', 'Short'],
  ['medium', 'Medium'],
  ['long', 'Long'],
  ['full', 'Full, with weekday'],
  ['relative', 'Relative (in 3 days)'],
  ['dd/MM/yyyy', 'Day/month/year'],
  ['MM/dd/yyyy', 'Month/day/year'],
  ['iso', 'ISO (year-month-day)'],
  ['d MMM yyyy', 'Day, short month, year'],
  ['EEEE d MMMM', 'Weekday, day, month'],
  ['month-year', 'Month and year'],
  ['time', 'Time only'],
  ['medium-time', 'Date and time'],
  ['long-time', 'Long date and time'],
];

export function previewDate(format: string, locale: string, timezone = 'UTC'): string {
  try {
    return formatDateIn(SAMPLE_DATE(), format, { locale, timezone, now: new Date(Date.now() - 3 * 86400000) });
  } catch {
    return '';
  }
}

/**
 * Pick a date format: the locale's own styles, common layouts, or a custom
 * pattern. Each option shows today's date in that format.
 */
export function DateFormatInput({ value, onChange, emptyLabel = 'As the email sets' }: { value: string; onChange: (v: string) => void; emptyLabel?: string }) {
  const t = useT();
  const { locale, timezone } = useFormatLocale();
  const listed = !value || DATE_PRESETS.some(([v]) => v === value);
  const [custom, setCustom] = useState(!listed);
  const options = [
    { value: '', label: t(emptyLabel) },
    ...DATE_PRESETS.map(([v, l]) => ({ value: v, label: `${t(l)} · ${previewDate(v, locale, timezone)}` })),
    { value: '__custom', label: t('Custom pattern…') },
  ];
  return (
    <div className="mb-format">
      <select
        className="mb-input"
        value={custom ? '__custom' : value}
        onChange={(e) => {
          if (e.target.value === '__custom') {
            setCustom(true);
            if (!value || listed) onChange('dd MMM yyyy');
          } else {
            setCustom(false);
            onChange(e.target.value);
          }
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {custom && (
        <>
          <TextInput value={value} onChange={onChange} placeholder="dd MMM yyyy" />
          <span className="mb-hint">
            {t('Shows as')} <strong>{previewDate(value || 'dd MMM yyyy', locale, timezone) || '—'}</strong>. {t("yyyy year, MM month, MMM short name, MMMM name, dd day, EEEE weekday, HH:mm time, 'text' as written.")}
          </span>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Formats on a merge tag                                             */
/* ------------------------------------------------------------------ */

const DATE_TYPES = ['date', 'datetime', 'audit', 'timeline'];
const NUMBER_TYPES = ['number', 'numbers', 'rating', 'progress', 'formula', 'duration'];

export function kindOfType(type: string | undefined): FormatKind | null {
  if (!type) return null;
  if (DATE_TYPES.includes(type)) return FormatKind.Date;
  if (NUMBER_TYPES.includes(type)) return FormatKind.Number;
  return FormatKind.Text;
}

const NUMBER_FILTERS = ['number', 'currency', 'percent', 'compact', 'unit', 'accounting'];
const CASE_FILTERS = ['upper', 'lower', 'capitalize'];

/** Short text for a chip: "Long", "EUR", "2 decimals", "Fallback". */
export function filtersLabel(filters: TagFilter[], t: Translate): string {
  const parts: string[] = [];
  for (const f of filters) {
    const [a0] = f.args;
    const preset = DATE_PRESETS.find(([v]) => v === a0)?.[1];
    if (f.name === 'date') parts.push(preset ? t(preset) : a0 && isDateStyle(a0) ? a0 : a0 || t('date'));
    else if (f.name === 'currency' || f.name === 'accounting') parts.push(a0 && !/^\d+$/.test(a0) ? a0.toUpperCase() : t('currency'));
    else if (f.name === 'number') parts.push(a0 ? t('{n} decimals', { n: a0 }) : t('number'));
    else if (f.name === 'percent') parts.push('%');
    else if (f.name === 'compact') parts.push(t('compact'));
    else if (f.name === 'unit') parts.push(a0 || t('unit'));
    else if (f.name === 'upper') parts.push('ABC');
    else if (f.name === 'lower') parts.push('abc');
    else if (f.name === 'capitalize') parts.push('Abc');
  }
  return parts.join(', ');
}

/**
 * How one merge tag shows: as a date, a number or text, with a fallback when
 * it's empty. Changes are kept in the tag ({{item.due | date: "long"}}).
 */
export function TagFormatPanel({
  label,
  type,
  filters,
  onApply,
  onClose,
}: {
  label: string;
  type?: string;
  filters: TagFilter[];
  onApply: (filters: TagFilter[]) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { locale, timezone, currency: emailCurrency } = useFormatLocale();
  const dateF = filters.find((f) => f.name === 'date');
  const numF = filters.find((f) => NUMBER_FILTERS.includes(f.name));
  const caseF = filters.find((f) => CASE_FILTERS.includes(f.name));
  const dflt = filters.find((f) => f.name === 'default');
  const [kind, setKind] = useState<FormatKind>(dateF ? FormatKind.Date : numF ? FormatKind.Number : kindOfType(type) ?? FormatKind.Text);
  const [dateFormat, setDateFormat] = useState(dateF?.args[0] ?? '');
  const [zone, setZone] = useState(dateF?.args[1] ?? '');
  const [numStyle, setNumStyle] = useState(numF?.name ?? '');
  const firstIsCode = numF && numF.args[0] && !/^\d+$/.test(numF.args[0]);
  const [code, setCode] = useState(numF && (numF.name === 'currency' || numF.name === 'accounting') && firstIsCode ? numF.args[0] : '');
  const [unit, setUnit] = useState(numF?.name === 'unit' ? numF.args[0] ?? '' : '');
  const decArg = numF ? (numF.name === 'number' || numF.name === 'percent' || numF.name === 'compact' ? numF.args[0] : firstIsCode ? numF.args[1] : numF.args[0]) : undefined;
  const [decimals, setDecimals] = useState(decArg && /^\d+$/.test(decArg) ? decArg : '');
  const [textCase, setTextCase] = useState(caseF?.name ?? '');
  const [fallback, setFallback] = useState(dflt?.args[0] ?? '');

  const build = (): TagFilter[] => {
    const out: TagFilter[] = [];
    if (kind === FormatKind.Date && dateFormat) out.push({ name: 'date', args: zone ? [dateFormat, zone] : [dateFormat] });
    if (kind === FormatKind.Number && numStyle) {
      const dec = decimals ? [decimals] : [];
      if (numStyle === 'currency' || numStyle === 'accounting') out.push({ name: numStyle, args: code ? [code, ...dec] : dec });
      else if (numStyle === 'unit') out.push({ name: 'unit', args: unit ? [unit] : [] });
      else out.push({ name: numStyle, args: dec });
    }
    if (kind === FormatKind.Text && textCase) out.push({ name: textCase, args: [] });
    if (fallback) out.push({ name: 'default', args: [fallback] });
    return out;
  };

  const numPreview = useMemo(() => {
    const spec: NumberSpec = {
      style: (numStyle || NumberStyle.Number) as NumberSpec['style'],
      decimals: decimals ? Number(decimals) : numStyle === 'number' || !numStyle ? undefined : undefined,
      currency: code || emailCurrency || 'USD',
      unit: unit || undefined,
    };
    try {
      return formatNumberIn(numStyle === 'percent' ? 42.5 : 12345.678, spec, locale);
    } catch {
      return '';
    }
  }, [numStyle, decimals, code, unit, locale, emailCurrency]);

  return (
    <div className="mb-tagformat" role="dialog" aria-label={t('Format of {tag}').replace('{tag}', label)} onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => {
      e.stopPropagation();
      if (e.key === 'Escape') onClose();
    }}>
      <div className="mb-tagformat-head">
        <strong>{label}</strong>
        <span className="mb-muted">{t('Shown in')} {locale.split('-u-')[0]}</span>
      </div>
      <Segmented
        value={kind}
        onChange={setKind}
        options={[
          { value: FormatKind.Date, label: 'Date' },
          { value: FormatKind.Number, label: 'Number' },
          { value: FormatKind.Text, label: 'Text' },
        ]}
      />
      {kind === FormatKind.Date && (
        <>
          <Field label="Date format">
            <DateFormatInput value={dateFormat} onChange={setDateFormat} emptyLabel="Email default" />
          </Field>
          {dateFormat && /time|H|h|m/.test(dateFormat) && (
            <Field label="Time zone" hint="Leave empty to use the reader's or the email's time zone">
              <TimeZoneInput value={zone} onChange={setZone} placeholder={timezone} />
            </Field>
          )}
        </>
      )}
      {kind === FormatKind.Number && (
        <>
          <Field label="Number format">
            <Select
              value={numStyle}
              onChange={setNumStyle}
              options={[
                { value: '', label: 'As it comes' },
                { value: 'number', label: 'Number' },
                { value: 'currency', label: 'Currency' },
                { value: 'percent', label: 'Percent (25 → 25%)' },
                { value: 'compact', label: 'Compact (12K)' },
                { value: 'accounting', label: 'Accounting ((50.00))' },
                { value: 'unit', label: 'With a unit' },
              ]}
            />
          </Field>
          {(numStyle === 'currency' || numStyle === 'accounting') && (
            <Field label="Currency" hint="Leave empty to use the reader's or the email's currency">
              <CurrencyInput value={code} onChange={setCode} placeholder={emailCurrency || 'USD'} />
            </Field>
          )}
          {numStyle === 'unit' && (
            <Field label="Unit">
              <Select
                value={unit}
                onChange={setUnit}
                options={['', 'kilometer', 'mile', 'meter', 'kilogram', 'pound', 'liter', 'hour', 'minute', 'day', 'gigabyte', 'celsius', 'fahrenheit'].map((u) => ({ value: u, label: u ? UNIT_LABELS[u] ?? u : 'Choose a unit' }))}
              />
            </Field>
          )}
          {numStyle && numStyle !== 'unit' && (
            <Field label="Decimals">
              <Select value={decimals} onChange={setDecimals} options={[{ value: '', label: 'Automatic' }, ...['0', '1', '2', '3'].map((d) => ({ value: d, label: d }))]} />
            </Field>
          )}
          {numStyle && <p className="mb-hint">{t('Shows as')} <strong>{numPreview}</strong></p>}
        </>
      )}
      {kind === FormatKind.Text && (
        <Field label="Letters">
          <Select
            value={textCase}
            onChange={setTextCase}
            options={[
              { value: '', label: 'As written' },
              { value: 'upper', label: 'UPPER CASE' },
              { value: 'lower', label: 'lower case' },
              { value: 'capitalize', label: 'First letter capital' },
            ]}
          />
        </Field>
      )}
      <Field label="If empty, show" hint="For example: there, as in Hi there">
        <TextInput value={fallback} onChange={setFallback} placeholder="Nothing" />
      </Field>
      <div className="mb-tagformat-actions">
        <button type="button" className="mb-btn" onClick={onClose}>
          {t('Cancel')}
        </button>
        <button type="button" className="mb-btn mb-btn-primary" onClick={() => onApply(build())}>
          {t('Apply')}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Email-wide formats                                                  */
/* ------------------------------------------------------------------ */

/** Locale, time zone, calendar, digits, date format and currency for the whole email. */
export function FormatsEditor({ value, onChange, lang }: { value: EmailFormats; onChange: (f: EmailFormats, key?: string) => void; lang?: string }) {
  const t = useT();
  const data = useContext(EditorContext)?.data;
  const dataLocale = data?.recipient?.locale || data?.locale;
  const f = value ?? {};
  const set = (patch: Partial<EmailFormats>, key?: string) => {
    const next: EmailFormats = { ...f, ...patch };
    (Object.keys(next) as (keyof EmailFormats)[]).forEach((k) => !next[k] && delete next[k]);
    onChange(next, key);
  };
  const locale = localeTag(f.locale || lang || 'en-US', { calendar: f.calendar, numbering: f.numbering });
  const tz = f.timezone || 'UTC';
  const sample = SAMPLE_DATE();
  let money = '';
  try {
    money = formatNumberIn(1234.5, { style: NumberStyle.Currency, currency: f.currency || 'USD' }, locale);
  } catch {
    /* ignore */
  }
  return (
    <>
      <Field label="Locale" hint="Order, names and digits of dates and numbers, e.g. en-GB writes 15/12/2026">
        <LocaleInput value={f.locale ?? ''} onChange={(l) => set({ locale: l || undefined }, 'fmt-locale')} placeholder={lang ? t('{lang} (the content language)', { lang }) : 'en-US'} />
      </Field>
      <Field label="Time zone" hint="For values with a time">
        <TimeZoneInput value={f.timezone ?? ''} onChange={(z) => set({ timezone: z || undefined }, 'fmt-tz')} placeholder="UTC" />
      </Field>
      <Field label="Date format">
        <DateFormatInput value={f.dateFormat ?? ''} onChange={(d) => set({ dateFormat: d || undefined }, 'fmt-date')} emptyLabel="Day, short month, year (default)" />
      </Field>
      <Field label="Currency" hint="For currency formats that don't name one">
        <CurrencyInput value={f.currency ?? ''} onChange={(c) => set({ currency: c || undefined }, 'fmt-cur')} placeholder="USD" />
      </Field>
      <Field label="Calendar">
        <Select value={f.calendar ?? ''} onChange={(calendar) => set({ calendar: calendar || undefined })} options={CALENDARS.map(([v, l]) => ({ value: v, label: l }))} />
      </Field>
      <Field label="Digits">
        <Select value={f.numbering ?? ''} onChange={(numbering) => set({ numbering: numbering || undefined })} options={NUMBERINGS.map(([v, l]) => ({ value: v, label: l }))} />
      </Field>
      <div className="mb-format-preview" aria-live="polite">
        <span className="mb-label">{t('Preview')}</span>
        <span>{formatDateIn(sample, f.dateFormat || 'dd MMM yyyy', { locale, timezone: 'UTC' })}</span>
        <span>{formatDateIn(sample, 'long-time', { locale, timezone: tz })}</span>
        <span>
          {formatNumberIn(1234567.891, { decimals: 2 }, locale)} · {money}
        </span>
      </div>
      <p className="mb-hint">{t("Each reader's own locale and time zone win when your app sends them with the data.")}</p>
      {dataLocale && <p className="mb-hint">{t('The sample data has its own locale ({locale}), so the canvas shows its formats.').replace('{locale}', dataLocale)}</p>}
    </>
  );
}
