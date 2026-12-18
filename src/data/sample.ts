/**
 * Sample data for the editor preview when no real item is chosen. Values are
 * generated per field type so every field and repeater shows something.
 */
import type { DataItem, DataSchema, FieldDef, FieldValue, RenderData } from '../types';
import { KnownFieldType } from "../types/enums";

const STATUS = [
  { label: 'Working on it', color: '#fdab3d' },
  { label: 'Done', color: '#00c875', isDone: true },
  { label: 'Stuck', color: '#e2445c' },
];

export function sampleValue(f: FieldDef, i = 0): FieldValue {
  const base = { id: f.id, type: f.type };
  const day = `2026-12-${String(15 + i).padStart(2, '0')}`;
  switch (f.type) {
    case KnownFieldType.Number:
      return { ...base, text: String(120 * (i + 1)), number: 120 * (i + 1), symbol: '$', direction: 'left' };
    case KnownFieldType.Status: {
      const s = STATUS[i % STATUS.length];
      return { ...base, text: s.label, label: s.label, color: s.color, isDone: !!s.isDone };
    }
    case KnownFieldType.Date:
      return { ...base, text: day, date: day };
    case KnownFieldType.Datetime:
      return { ...base, text: `${day} 09:30`, date: day, time: '09:30:00' };
    case KnownFieldType.DateRange:
      return { ...base, text: '2026-12-01 - 2026-12-20', from: '2026-12-01', to: '2026-12-20' };
    case KnownFieldType.Time:
      return { ...base, text: '09:30', hour: 9, minute: 30 };
    case KnownFieldType.Boolean:
      return { ...base, text: i % 2 ? '' : 'v', checked: i % 2 === 0 };
    case KnownFieldType.Rating:
      return { ...base, text: String(4 - (i % 3)), rating: 4 - (i % 3) };
    case KnownFieldType.Progress:
      return { ...base, text: `${40 + i * 20}%`, percent: 40 + i * 20 };
    case KnownFieldType.Breakdown:
      return { ...base, text: '', parts: [{ label: 'Done', color: '#00c875', count: 3 }, { label: 'Working on it', color: '#fdab3d', count: 2 }] };
    case KnownFieldType.Email:
      return { ...base, text: 'alex@example.com', email: 'alex@example.com' };
    case KnownFieldType.Phone:
      return { ...base, text: '+1 555 0100', phone: '+15550100' };
    case KnownFieldType.Link:
      return { ...base, text: 'https://example.com', url: 'https://example.com', urlText: 'example.com' };
    case KnownFieldType.Location:
      return { ...base, text: 'Dubai, UAE', address: 'Dubai, UAE' };
    case KnownFieldType.Country:
      return { ...base, text: 'United Arab Emirates', countryCode: 'AE' };
    case KnownFieldType.Color:
      return { ...base, text: '#579bfc', color: '#579bfc' };
    case KnownFieldType.LongText:
    case KnownFieldType.RichText:
      return { ...base, text: 'A longer note\nwith two lines.' };
    case KnownFieldType.Id:
      return { ...base, text: String(1000 + i), number: 1000 + i };
    case KnownFieldType.Audit:
      return { ...base, text: '2026-12-10T09:00:00Z', at: '2026-12-10T09:00:00Z', by: { id: '1', name: 'Alex Kim' } };
    case KnownFieldType.Duration:
      return { ...base, text: '03:20:00', durationSeconds: 12000 };
    case KnownFieldType.People:
      return { ...base, text: 'Alex Kim, Sam Lee', people: [{ id: '1', name: 'Alex Kim', email: 'alex@example.com' }, { id: '2', name: 'Sam Lee', email: 'sam@example.com' }] };
    case KnownFieldType.Tags:
      return { ...base, text: 'vip, renewal', tags: [{ name: 'vip', color: '#a25ddc' }, { name: 'renewal', color: '#579bfc' }] };
    case KnownFieldType.Files:
      return { ...base, text: 'proposal.pdf', files: [{ name: 'proposal.pdf', url: 'https://example.com/proposal.pdf' }] };
    case KnownFieldType.Lookup:
      return { ...base, text: 'Linked A, Linked B', mirrored: [{ itemId: 'm1', text: 'Linked A' }, { itemId: 'm2', text: 'Linked B' }] };
    case KnownFieldType.Relation:
      return { ...base, text: 'Linked A, Linked B', linkedItemIds: ['r1', 'r2'] };
    default:
      return { ...base, text: `${f.title} ${i + 1}` };
  }
}

function sampleItem(name: string, fields: FieldDef[], i: number): DataItem {
  const out: Record<string, FieldValue> = {};
  fields.forEach((f) => {
    out[f.id] = sampleValue(f, i);
  });
  return { id: `sample-${i}`, name, fields: out };
}

export function sampleData(schema: DataSchema): RenderData {
  const item = sampleItem('Sample item', schema.fields, 0);
  item.url = 'https://example.com/items/1';
  if (schema.childFields) item.children = ['First child', 'Second child', 'Third child'].map((n, i) => sampleItem(n, schema.childFields!, i));
  item.related = {};
  Object.entries(schema.relations ?? {}).forEach(([fieldId, rel]) => {
    item.related![fieldId] = ['Linked A', 'Linked B'].map((n, i) => sampleItem(n, rel.fields, i));
  });
  const globals: RenderData['globals'] = {};
  (schema.globals ?? []).forEach((g) => {
    globals[g.namespace] = Object.fromEntries(g.keys.map((k) => [k.key, `${k.label}`]));
  });
  return { item, globals };
}
