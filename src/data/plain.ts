import type { DataItem, DataSchema, FieldDef, FieldType, FieldValue, FromPlainOptions, PersonRef, PlainData, PlainItem, RenderData } from "../types/data";
import { KnownFieldType } from "../types/enums";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;
/** One @, no spaces, and a dot inside the domain. Checked without a regex so long inputs stay linear. */
const looksLikeEmail = (v: string): boolean => {
  if (v.length > 320 || /\s/.test(v)) return false;
  const at = v.indexOf('@');
  if (at < 1 || at !== v.lastIndexOf('@')) return false;
  const dot = v.lastIndexOf('.');
  return dot > at + 1 && dot < v.length - 1;
};
const URL_RE = /^https?:\/\/\S+$/i;
const RESERVED = new Set(['id', 'name', 'url', 'children', 'related', 'updates', 'group', 'createdAt', 'updatedAt']);

/** True when the value already is a FieldValue ({ type, text }). */
function isFieldValue(v: unknown): v is FieldValue {
  return !!v && typeof v === 'object' && !Array.isArray(v) && typeof (v as FieldValue).type === 'string' && typeof (v as FieldValue).text === 'string';
}

function guessType(v: unknown): FieldType {
  if (typeof v === 'number') return KnownFieldType.Number;
  if (typeof v === 'boolean') return KnownFieldType.Boolean;
  if (typeof v === 'string') {
    if (DATE.test(v)) return KnownFieldType.Date;
    if (DATETIME.test(v)) return KnownFieldType.Datetime;
    if (looksLikeEmail(v)) return KnownFieldType.Email;
    if (URL_RE.test(v)) return KnownFieldType.Link;
    return v.includes('\n') ? KnownFieldType.LongText : KnownFieldType.Text;
  }
  if (Array.isArray(v)) {
    if (v.every((x) => typeof x === 'string')) return KnownFieldType.Tags;
    if (v.every((x) => x && typeof x === 'object' && 'url' in x)) return KnownFieldType.Files;
    if (v.every((x) => x && typeof x === 'object' && ('email' in x || 'photo' in x))) return KnownFieldType.People;
    return KnownFieldType.Tags;
  }
  if (v && typeof v === 'object') {
    if ('label' in v || ('color' in v && 'text' in v)) return KnownFieldType.Status;
    if ('from' in v || 'to' in v) return KnownFieldType.DateRange;
    if ('percent' in v) return KnownFieldType.Progress;
    if ('url' in v) return KnownFieldType.Link;
  }
  return KnownFieldType.Text;
}

/** One plain value as a FieldValue of the given (or guessed) type. */
export function toFieldValue(id: string, v: unknown, type?: FieldType): FieldValue {
  if (isFieldValue(v)) return { ...v, id: v.id ?? id };
  const t = type ?? guessType(v);
  const base = { id, type: t, value: v };
  if (v === null || v === undefined) return { ...base, text: '' };
  const o = (typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, any>;
  switch (t) {
    case KnownFieldType.Number:
    case KnownFieldType.Rating:
    case KnownFieldType.Duration: {
      const n = typeof v === 'number' ? v : Number(o.number ?? o.value ?? v);
      return { ...base, text: Number.isFinite(n) ? String(n) : String(v), number: Number.isFinite(n) ? n : null, ...(t === KnownFieldType.Rating ? { rating: n } : {}), ...(o.symbol ? { symbol: o.symbol } : {}) };
    }
    case KnownFieldType.Progress: {
      const n = typeof v === 'number' ? v : Number(o.percent);
      return { ...base, text: `${n}%`, percent: n, number: n };
    }
    case KnownFieldType.Boolean:
      return { ...base, text: v ? 'Yes' : 'No', checked: !!v };
    case KnownFieldType.Date:
    case KnownFieldType.Datetime: {
      const s = String(typeof v === 'string' ? v : o.date ?? '');
      const [date, rest] = s.split(/[T ]/);
      return { ...base, text: s, date, time: rest ? rest.slice(0, 5) : null };
    }
    case KnownFieldType.DateRange:
      return { ...base, text: [o.from, o.to].filter(Boolean).join(' – '), from: o.from ?? null, to: o.to ?? null };
    case KnownFieldType.Status:
      if (typeof v === 'string') return { ...base, text: v, label: v };
      return { ...base, text: String(o.label ?? o.text ?? ''), label: String(o.label ?? o.text ?? ''), ...(o.color ? { color: o.color } : {}), ...(o.isDone !== undefined ? { isDone: !!o.isDone } : {}) };
    case KnownFieldType.Email:
      return { ...base, text: String(o.email ?? v), email: String(o.email ?? v), url: `mailto:${o.email ?? v}` };
    case KnownFieldType.Phone:
      return { ...base, text: String(o.phone ?? v), phone: String(o.phone ?? v) };
    case KnownFieldType.Link:
      return typeof v === 'string' ? { ...base, text: v, url: v } : { ...base, text: String(o.text ?? o.url ?? ''), url: String(o.url ?? ''), ...(o.text ? { urlText: String(o.text) } : {}) };
    case KnownFieldType.People: {
      const people: PersonRef[] = (Array.isArray(v) ? v : [v]).map((p: any, i) => (typeof p === 'string' ? { id: String(i), name: p } : { id: String(p.id ?? i), name: String(p.name ?? p.email ?? ''), ...(p.email ? { email: p.email } : {}), ...(p.photo ? { photo: p.photo } : {}), ...(p.title ? { title: p.title } : {}) }));
      return { ...base, text: people.map((p) => p.name).join(', '), people };
    }
    case KnownFieldType.Files: {
      const files = (Array.isArray(v) ? v : [v]).map((f: any) => ({ name: String(f.name ?? f.url ?? ''), url: String(f.url ?? ''), ...(f.isImage !== undefined ? { isImage: !!f.isImage } : /\.(png|jpe?g|gif|webp)(\?|$)/i.test(String(f.url)) ? { isImage: true } : {}) }));
      return { ...base, text: files.map((f) => f.name).join(', '), files };
    }
    case KnownFieldType.Tags: {
      const tags = (Array.isArray(v) ? v : [v]).map((x: any) => (typeof x === 'string' ? { name: x } : { name: String(x.name ?? x.label ?? ''), ...(x.color ? { color: x.color } : {}) }));
      return { ...base, text: tags.map((x) => x.name).join(', '), tags, labels: tags.map((x) => x.name) };
    }
    case KnownFieldType.Location:
      return typeof v === 'string' ? { ...base, text: v, address: v } : { ...base, text: String(o.address ?? ''), address: o.address, lat: o.lat, lng: o.lng };
    case KnownFieldType.Color:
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
