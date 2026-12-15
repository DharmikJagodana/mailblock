/**
 * Plain JSON in: turn an ordinary object ({ name: "Acme renewal", amount:
 * 12500, close_date: "2026-12-31", lines: [...] }) into the RenderData the
 * renderer reads. Types are read from a DataSchema when given, else guessed
 * from the values.
 */
import type { DataItem, DataSchema, FieldDef, FieldType, FieldValue, PersonRef, RenderData } from './types';

export interface PlainItem {
  id?: string | number;
  name?: string;
  url?: string;
  /** Child items (order lines, subtasks). Also read from the field named by childrenKey. */
  children?: PlainItem[];
  /** Linked items per relation field. */
  related?: Record<string, PlainItem[]>;
  [field: string]: unknown;
}

export interface PlainData {
  item: PlainItem;
  /** Extra namespaces for {{company.name}} style tags. */
  globals?: Record<string, Record<string, unknown>>;
  vars?: Record<string, string>;
  locale?: string;
  timezone?: string;
  calendar?: string;
  numbering?: string;
  currency?: string;
  dateFormat?: string;
  /** The person the email goes to: { locale, timezone, calendar, numbering, currency, dateFormat, language }. */
  recipient?: import('./locale').RecipientLocale;
}

export interface FromPlainOptions {
  /** Field types; without it they are guessed. */
  schema?: DataSchema | null;
  /** A field holding the child items when they aren't under "children", e.g. "lines". */
  childrenKey?: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^https?:\/\/\S+$/i;
const RESERVED = new Set(['id', 'name', 'url', 'children', 'related', 'updates', 'group', 'createdAt', 'updatedAt']);

/** True when the value already is a FieldValue ({ type, text }). */
function isFieldValue(v: unknown): v is FieldValue {
  return !!v && typeof v === 'object' && !Array.isArray(v) && typeof (v as FieldValue).type === 'string' && typeof (v as FieldValue).text === 'string';
}

function guessType(v: unknown): FieldType {
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'boolean';
  if (typeof v === 'string') {
    if (DATE.test(v)) return 'date';
    if (DATETIME.test(v)) return 'datetime';
    if (EMAIL.test(v)) return 'email';
    if (URL_RE.test(v)) return 'link';
    return v.includes('\n') ? 'long_text' : 'text';
  }
  if (Array.isArray(v)) {
    if (v.every((x) => typeof x === 'string')) return 'tags';
    if (v.every((x) => x && typeof x === 'object' && 'url' in x)) return 'files';
    if (v.every((x) => x && typeof x === 'object' && ('email' in x || 'photo' in x))) return 'people';
    return 'tags';
  }
  if (v && typeof v === 'object') {
    if ('label' in v || ('color' in v && 'text' in v)) return 'status';
    if ('from' in v || 'to' in v) return 'date_range';
    if ('percent' in v) return 'progress';
    if ('url' in v) return 'link';
  }
  return 'text';
}

/** One plain value as a FieldValue of the given (or guessed) type. */
export function toFieldValue(id: string, v: unknown, type?: FieldType): FieldValue {
  if (isFieldValue(v)) return { ...v, id: v.id ?? id };
  const t = type ?? guessType(v);
  const base = { id, type: t, value: v };
  if (v === null || v === undefined) return { ...base, text: '' };
  const o = (typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, any>;
  switch (t) {
    case 'number':
    case 'rating':
    case 'duration': {
      const n = typeof v === 'number' ? v : Number(o.number ?? o.value ?? v);
      return { ...base, text: Number.isFinite(n) ? String(n) : String(v), number: Number.isFinite(n) ? n : null, ...(t === 'rating' ? { rating: n } : {}), ...(o.symbol ? { symbol: o.symbol } : {}) };
    }
    case 'progress': {
      const n = typeof v === 'number' ? v : Number(o.percent);
      return { ...base, text: `${n}%`, percent: n, number: n };
    }
    case 'boolean':
      return { ...base, text: v ? 'Yes' : 'No', checked: !!v };
    case 'date':
    case 'datetime': {
      const s = String(typeof v === 'string' ? v : o.date ?? '');
      const [date, rest] = s.split(/[T ]/);
      return { ...base, text: s, date, time: rest ? rest.slice(0, 5) : null };
    }
    case 'date_range':
      return { ...base, text: [o.from, o.to].filter(Boolean).join(' – '), from: o.from ?? null, to: o.to ?? null };
    case 'status':
      if (typeof v === 'string') return { ...base, text: v, label: v };
      return { ...base, text: String(o.label ?? o.text ?? ''), label: String(o.label ?? o.text ?? ''), ...(o.color ? { color: o.color } : {}), ...(o.isDone !== undefined ? { isDone: !!o.isDone } : {}) };
    case 'email':
      return { ...base, text: String(o.email ?? v), email: String(o.email ?? v), url: `mailto:${o.email ?? v}` };
    case 'phone':
      return { ...base, text: String(o.phone ?? v), phone: String(o.phone ?? v) };
    case 'link':
      return typeof v === 'string' ? { ...base, text: v, url: v } : { ...base, text: String(o.text ?? o.url ?? ''), url: String(o.url ?? ''), ...(o.text ? { urlText: String(o.text) } : {}) };
    case 'people': {
      const people: PersonRef[] = (Array.isArray(v) ? v : [v]).map((p: any, i) => (typeof p === 'string' ? { id: String(i), name: p } : { id: String(p.id ?? i), name: String(p.name ?? p.email ?? ''), ...(p.email ? { email: p.email } : {}), ...(p.photo ? { photo: p.photo } : {}), ...(p.title ? { title: p.title } : {}) }));
      return { ...base, text: people.map((p) => p.name).join(', '), people };
    }
    case 'files': {
      const files = (Array.isArray(v) ? v : [v]).map((f: any) => ({ name: String(f.name ?? f.url ?? ''), url: String(f.url ?? ''), ...(f.isImage !== undefined ? { isImage: !!f.isImage } : /\.(png|jpe?g|gif|webp)(\?|$)/i.test(String(f.url)) ? { isImage: true } : {}) }));
      return { ...base, text: files.map((f) => f.name).join(', '), files };
    }
    case 'tags': {
      const tags = (Array.isArray(v) ? v : [v]).map((x: any) => (typeof x === 'string' ? { name: x } : { name: String(x.name ?? x.label ?? ''), ...(x.color ? { color: x.color } : {}) }));
      return { ...base, text: tags.map((x) => x.name).join(', '), tags, labels: tags.map((x) => x.name) };
    }
    case 'location':
      return typeof v === 'string' ? { ...base, text: v, address: v } : { ...base, text: String(o.address ?? ''), address: o.address, lat: o.lat, lng: o.lng };
    case 'color':
      return { ...base, text: String(v), color: String(v) };
    default:
      return { ...base, text: typeof v === 'object' ? JSON.stringify(v) : String(v) };
  }
}

function toItem(p: PlainItem, fields: FieldDef[] | undefined, childFields: FieldDef[] | undefined, opts: FromPlainOptions, relations: DataSchema['relations'], index = 0): DataItem {
  const types = new Map((fields ?? []).map((f) => [f.id, f.type]));
  const childKey = opts.childrenKey;
  const out: DataItem = {
    id: String(p.id ?? index + 1),
    name: String(p.name ?? p.title ?? ''),
    ...(p.url ? { url: String(p.url) } : {}),
    fields: {},
  };
  for (const [k, v] of Object.entries(p)) {
    if (RESERVED.has(k) || k === childKey) continue;
    out.fields[k] = toFieldValue(k, v, types.get(k));
  }
  const kids = (childKey ? p[childKey] : undefined) ?? p.children;
  if (Array.isArray(kids)) out.children = (kids as PlainItem[]).map((c, i) => toItem(c, childFields, undefined, { ...opts, childrenKey: undefined }, undefined, i));
  if (p.related && typeof p.related === 'object') {
    out.related = {};
    for (const [rel, list] of Object.entries(p.related)) {
      out.related[rel] = (Array.isArray(list) ? list : []).map((c, i) => toItem(c, relations?.[rel]?.fields, undefined, { ...opts, childrenKey: undefined }, undefined, i));
    }
  }
  return out;
}

/** Plain JSON → RenderData. Already-typed data (fields with { type, text }) passes through. */
export function fromPlainData(input: PlainData, opts: FromPlainOptions = {}): RenderData {
  const s = opts.schema ?? null;
  const item = toItem(input.item ?? {}, s?.fields, s?.childFields, opts, s?.relations);
  return {
    item,
    ...(input.globals ? { globals: input.globals } : {}),
    ...(input.vars ? { vars: input.vars } : {}),
    ...(input.locale ? { locale: input.locale } : {}),
    ...(input.timezone ? { timezone: input.timezone } : {}),
    ...(input.dateFormat ? { dateFormat: input.dateFormat } : {}),
    ...(input.calendar ? { calendar: input.calendar } : {}),
    ...(input.numbering ? { numbering: input.numbering } : {}),
    ...(input.currency ? { currency: input.currency } : {}),
    ...(input.recipient && typeof input.recipient === 'object' ? { recipient: input.recipient } : {}),
  };
}

/** True when the data is already RenderData (item.fields of typed values). */
export function isRenderData(v: unknown): v is RenderData {
  const item = (v as RenderData | null)?.item;
  return !!item && typeof item === 'object' && !!item.fields && typeof item.fields === 'object' && Object.values(item.fields).every(isFieldValue);
}
