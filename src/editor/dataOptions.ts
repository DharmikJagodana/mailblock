import type { DataSchema, FieldDef } from "../types/data";
import type { DataSource } from "../types/design";
import type { MergeTag } from "../types/editor";
import type { PathOption } from '../types/internal';
import { KnownFieldType } from '../types/enums';

const BUILT_INS: PathOption[] = [
  { value: 'name', label: 'Name', type: 'text' },
  { value: 'id', label: 'ID', type: 'id' },
  { value: 'url', label: 'Link to item', type: 'link' },
  { value: 'group', label: 'Group', type: 'text' },
  { value: 'created_at', label: 'Created at', type: 'audit' },
  { value: 'updated_at', label: 'Updated at', type: 'audit' },
];

const fieldOptions = (fields: FieldDef[]): PathOption[] => fields.map((f) => ({ value: f.id, label: f.title, type: f.type }));

/** Fields of the email's own item. */
export function itemPathOptions(schema: DataSchema | null): PathOption[] {
  return [...BUILT_INS, ...fieldOptions(schema?.fields ?? []).filter((f) => !BUILT_INS.some((b) => b.value === f.value))];
}

/** Fields available on each entry of a repeat source. */
export function sourcePathOptions(schema: DataSchema | null, source: DataSource): PathOption[] {
  const base: PathOption[] = [{ value: 'index', label: '# (row number)', type: 'number' }];
  switch (source.kind) {
    case 'children':
      return [...base, ...BUILT_INS.slice(0, 3), ...fieldOptions(schema?.childFields ?? [])];
    case 'related': {
      const rel = schema?.relations?.[source.field];
      return [...base, ...BUILT_INS.slice(0, 3), ...fieldOptions(rel?.fields ?? [])];
    }
    case 'list': {
      const type = schema?.fields.find((f) => f.id === source.field)?.type;
      if (type === KnownFieldType.People)
        return [...base, { value: 'name', label: 'Name' }, { value: 'email', label: 'Email', type: 'email' }, { value: 'title', label: 'Title' }, { value: 'photo', label: 'Photo', type: 'files' }];
      if (type === KnownFieldType.Files) return [...base, { value: 'name', label: 'File name' }, { value: 'url', label: 'URL', type: 'link' }, { value: 'image', label: 'Image', type: 'files' }];
      if (type === KnownFieldType.Lookup) return [...base, { value: 'name', label: 'Value' }];
      return [...base, { value: 'name', label: 'Label' }, { value: 'color', label: 'Colour', type: 'color' }];
    }
    case 'updates':
      return [...base, { value: 'name', label: 'Text' }, { value: 'author', label: 'Author' }, { value: 'created_at', label: 'Posted at', type: 'audit' }];
    default:
      return base;
  }
}

/** Repeat sources offered by the schema. */
export function sourceOptions(schema: DataSchema | null, t: (text: string, vars?: Record<string, string | number>) => string = (s) => s): { value: string; label: string; source: DataSource; raw: true }[] {
  /** Labels are translated here (or are data), so Select shows them as they are. */
  const out: { value: string; label: string; source: DataSource; raw: true }[] = [];
  if (!schema || schema.childFields) out.push({ value: 'children', label: schema?.childLabel || t('Child items'), source: { kind: 'children' }, raw: true });
  Object.entries(schema?.relations ?? {}).forEach(([field, rel]) =>
    out.push({ value: `related:${field}`, label: t('{name} (linked)', { name: rel.name }), source: { kind: 'related', field }, raw: true })
  );
  (schema?.fields ?? [])
    .filter((f) => ['people', 'files', 'tags', 'lookup'].includes(f.type))
    .forEach((f) => out.push({ value: `list:${f.id}`, label: t('{field} (each value)', { field: f.title }), source: { kind: 'list', field: f.id }, raw: true }));
  out.push({ value: 'updates', label: t('Updates / comments'), source: { kind: 'updates' }, raw: true });
  return out;
}

export function sourceKey(s: DataSource): string {
  return s.kind === 'children' || s.kind === 'updates' ? s.kind : `${s.kind}:${s.field}`;
}

/** Merge tags for the menu: item fields, globals, plus custom tags from the host app. */
export function buildMergeTags(schema: DataSchema | null, extra: MergeTag[] = [], prefix = 'item'): MergeTag[] {
  const tags: MergeTag[] = itemPathOptions(schema).map((o) => ({ value: `${prefix}.${o.value}`, label: o.label, group: schema?.name || 'Item', ...(o.type ? { type: o.type } : {}) }));
  (schema?.globals ?? []).forEach((g) => g.keys.forEach((k) => tags.push({ value: `${g.namespace}.${k.key}`, label: k.label, group: g.label })));
  return [...tags, ...extra];
}
