/**
 * Data contracts: the data a template needs, worked out from its merge tags,
 * field and repeater blocks, repeated rows and conditions, plus what the
 * author adds (design.contract: optional fields, descriptions, examples).
 *
 * Use it to tell the sending system what to provide (contractJsonSchema), and
 * to check data before a send (validateData), so an email never goes out with
 * an empty name or a missing order list.
 */
import type { Block, Condition, DataSource, EmailDesign, Row } from '../schema/types';
import type { DataItem, DataSchema, FieldDef, FieldValue, RenderData } from './types';
import { fromPlainData, isRenderData, type PlainData } from './plain';
import { listItems, resolvePath, rootScope } from './scope';
import { MERGE_TAG } from './filters';
import { BLOCK_NAMES, english, text as tx, type Text } from '../text';

/** A place in the design: plain English for APIs, and a template the editor translates. */
type Where = { s: string; t: Text };

export type ContractUse = 'text' | 'link' | 'image' | 'field' | 'list' | 'condition' | 'date';

export interface ContractField {
  /** "item.status", "company.name", "item.children[].qty", or a list itself: "item.children[]". */
  path: string;
  /** Field type from the data schema ("number", "date"...), "list" for lists, or "unknown". */
  type: string;
  /** Must have a value for the email to read right. Fields only used in conditions, or with a fallback, are optional. */
  required: boolean;
  /** Where the template uses it. */
  usedIn: { nodeId?: string; where: string; whereText?: Text; as: ContractUse }[];
  description?: string;
  example?: string;
  /** For list entries: the list it belongs to ("item.children[]"). */
  list?: string;
}

export interface DataContract {
  fields: ContractField[];
}

export interface ContractOptions {
  schema?: DataSchema | null;
  /** Merge tag prefix for the item. Default "item". */
  tokenPrefix?: string;
  /** Tags your send pipeline fills ("unsubscribe_url"); left out of the contract. */
  knownTags?: string[];
}

const TAG = MERGE_TAG;
const LOOP_VARS = new Set(['index', 'count', 'total']);

/** The list path for a repeat source, relative to the scope it sits in. */
function sourcePath(base: string, src: DataSource): string {
  switch (src.kind) {
    case 'children':
      return `${base}.children[]`;
    case 'related':
      return `${base}.${src.field}[]`;
    case 'list':
      return `${base}.${src.field}[]`;
    case 'updates':
      return `${base}.updates[]`;
  }
}

function fieldType(schema: DataSchema | null | undefined, path: string, lists: Map<string, DataSource>): string {
  if (!schema) return 'unknown';
  const m = /^(.*)\[\]\.([^.]+)$/.exec(path);
  const find = (defs: FieldDef[] | undefined, id: string) => defs?.find((f) => f.id === id)?.type;
  const builtin = (k: string) => (k === 'name' ? 'text' : k === 'url' ? 'link' : k === 'id' ? 'id' : undefined);
  if (m) {
    const src = lists.get(`${m[1]}[]`);
    const key = m[2];
    if (src?.kind === 'children') return builtin(key) ?? find(schema.childFields, key) ?? 'unknown';
    if (src?.kind === 'related') return builtin(key) ?? find(schema.relations?.[src.field]?.fields, key) ?? 'unknown';
    if (src?.kind === 'list') return key === 'name' ? 'text' : key === 'email' ? 'email' : 'unknown';
    return builtin(key) ?? 'unknown';
  }
  const parts = path.split('.');
  if (parts.length === 2 && parts[0] === 'item') return builtin(parts[1]) ?? find(schema.fields, parts[1]) ?? 'unknown';
  return 'text';
}

/** Work out what data the design needs. Author notes in design.contract are applied on top. */
export function dataContract(design: EmailDesign, opts: ContractOptions = {}): DataContract {
  const prefix = opts.tokenPrefix || 'item';
  const known = new Set(opts.knownTags ?? []);
  const byPath = new Map<string, ContractField>();
  const lists = new Map<string, DataSource>();

  const add = (path: string, as: ContractUse, where: Where, nodeId: string | undefined, required: boolean, list?: string) => {
    const f = byPath.get(path) ?? { path, type: 'unknown', required: false, usedIn: [], ...(list ? { list } : {}) };
    f.required = f.required || required;
    if (!f.usedIn.some((u) => u.nodeId === nodeId && u.as === as)) f.usedIn.push({ ...(nodeId ? { nodeId } : {}), where: where.s, whereText: where.t, as });
    byPath.set(path, f);
  };

  /** Map a tag or field path to a contract path in this scope. scopes[0] is the email's item. */
  const toPath = (raw: string, scopes: string[]): string | null => {
    let p = raw.trim();
    let depth = scopes.length - 1;
    while (p.startsWith('parent.')) {
      p = p.slice(7);
      depth = Math.max(0, depth - 1);
    }
    if (LOOP_VARS.has(p) || known.has(p) || known.has(raw)) return null;
    const base = scopes[depth];
    if (p.startsWith(`${prefix}.`)) return `${base}.${p.slice(prefix.length + 1)}`;
    if (!p.includes('.')) return depth > 0 || ['name', 'url', 'id'].includes(p) ? `${base}.${p}` : p; // bare tags
    return p; // globals: company.name
  };

  const scanText = (text: unknown, as: ContractUse, where: Where, nodeId: string | undefined, scopes: string[]) => {
    if (typeof text !== 'string') return;
    for (const m of text.matchAll(TAG)) {
      const p = toPath(m[1], scopes);
      // A tag with a default ({{item.first_name | default: "there"}}) can be missing.
      if (p) add(p, as, where, nodeId, !/\|\s*default\b/.test(m[2] ?? ''), scopes.length > 1 && p.startsWith(scopes[scopes.length - 1] + '.') ? scopes[scopes.length - 1] : undefined);
    }
  };
  const scanCondition = (c: Condition | null | undefined, where: Where, nodeId: string | undefined, scopes: string[]) => {
    for (const r of c?.rules ?? []) {
      const p = toPath(r.path.includes('.') || scopes.length > 1 ? r.path : `${prefix}.${r.path}`, scopes);
      if (p) add(p, 'condition', where, nodeId, false);
    }
  };
  const enterList = (src: DataSource, scopes: string[], where: Where, nodeId: string, required: boolean) => {
    const list = sourcePath(scopes[scopes.length - 1], src);
    lists.set(list, src);
    add(list, 'list', where, nodeId, required);
    return [...scopes, list];
  };

  const scanBlock = (b: Block, where: Where, scopes: string[]) => {
    const w: Where = { s: `${where.s} › ${b.type}`, t: tx('{where} › {block}', { where: where.t, block: tx(BLOCK_NAMES[b.type] ?? b.type) }) };
    scanCondition(b.condition, w, b.id, scopes);
    const props = b.props as unknown as Record<string, unknown>;
    switch (b.type) {
      case 'field': {
        const raw = b.props.path.includes('.') ? b.props.path : `${prefix}.${b.props.path}`;
        const p = toPath(raw, scopes);
        if (p) add(p, 'field', w, b.id, !b.props.fallback?.trim(), scopes.length > 1 ? scopes[scopes.length - 1] : undefined);
        scanText(b.props.label, 'text', w, b.id, scopes);
        return;
      }
      case 'repeater': {
        const inner = enterList(b.props.source, scopes, w, b.id, !b.props.emptyText?.trim());
        const list = inner[inner.length - 1];
        for (const c of b.props.columns) if (c.path && c.path !== 'index') add(`${list}.${c.path.replace(new RegExp(`^${prefix}\\.`), '')}`, 'field', w, b.id, false, list);
        scanCondition(b.props.filter, w, b.id, inner);
        return;
      }
      case 'timer':
        scanText(b.props.endAt, 'date', w, b.id, scopes);
        return;
      case 'image':
        scanText(b.props.src, 'image', w, b.id, scopes);
        scanText(b.props.href, 'link', w, b.id, scopes);
        scanText(b.props.alt, 'text', w, b.id, scopes);
        return;
      case 'button':
        scanText(b.props.text, 'text', w, b.id, scopes);
        scanText(b.props.href, 'link', w, b.id, scopes);
        return;
      default:
        for (const v of Object.values(props)) {
          if (typeof v === 'string') scanText(v, 'text', w, b.id, scopes);
          else if (Array.isArray(v)) scanText(JSON.stringify(v), 'text', w, b.id, scopes);
          else if (v && typeof v === 'object') scanText(JSON.stringify(v), 'text', w, b.id, scopes);
        }
    }
  };

  scanText(design.meta?.subject, 'text', { s: 'Subject', t: tx('Subject') }, undefined, ['item']);
  scanText(design.body.preheader, 'text', { s: 'Preheader', t: tx('Preheader') }, undefined, ['item']);
  const groupScopes = new Map<string, string[]>();
  design.rows.forEach((row: Row, ri) => {
    if (row.component) return;
    const where: Where = { s: `Row ${ri + 1}${row.name ? ` (${row.name})` : ''}`, t: row.name ? tx('Row {n} ({name})', { n: ri + 1, name: row.name }) : tx('Row {n}', { n: ri + 1 }) };
    let scopes = ['item'];
    const g = row.group ? design.groups?.[row.group] : null;
    if (g?.repeat) {
      if (!groupScopes.has(g.id)) groupScopes.set(g.id, enterList(g.repeat.source, scopes, { s: `Group "${g.name ?? g.id}"`, t: tx('Group "{name}"', { name: g.name ?? g.id }) }, g.id, true));
      scopes = groupScopes.get(g.id)!;
    }
    scanCondition(row.condition, where, row.id, scopes);
    if (row.repeat) {
      scopes = enterList(row.repeat.source, scopes, where, row.id, true);
      scanCondition(row.repeat.filter, where, row.id, scopes);
    }
    row.columns.forEach((c) => c.blocks.forEach((b) => scanBlock(b, where, scopes)));
  });

  const notes = design.contract?.fields ?? {};
  const fields = [...byPath.values()].map((f) => {
    const n = notes[f.path];
    const type = n?.type ?? (f.path.endsWith('[]') ? 'list' : fieldType(opts.schema, f.path, lists));
    return { ...f, type, ...(n?.required !== undefined ? { required: n.required } : {}), ...(n?.description ? { description: n.description } : {}), ...(n?.example ? { example: n.example } : {}) };
  });
  fields.sort((a, b) => a.path.localeCompare(b.path));
  return { fields };
}

// ---- JSON Schema for the data (the PlainData shape renderJson accepts) ----

function leafSchema(type: string): Record<string, unknown> {
  switch (type) {
    case 'number':
    case 'rating':
    case 'progress':
    case 'duration':
      return { type: ['number', 'string'] };
    case 'boolean':
      return { type: 'boolean' };
    case 'date':
      return { type: 'string', format: 'date' };
    case 'datetime':
      return { type: 'string', format: 'date-time' };
    case 'email':
      return { type: 'string', format: 'email' };
    case 'link':
      return { anyOf: [{ type: 'string', format: 'uri' }, { type: 'object' }] };
    case 'people':
    case 'tags':
    case 'files':
      return { anyOf: [{ type: 'array' }, { type: 'string' }, { type: 'object' }] };
    case 'unknown':
      return {};
    default:
      return { anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'object' }] };
  }
}

type Obj = { type: 'object'; properties: Record<string, any>; required: string[] };
const obj = (): Obj => ({ type: 'object', properties: {}, required: [] });

/**
 * A JSON Schema for the data to send with this template, in the plain shape
 * renderJson takes: { item: { name, <field>: value, children: [...] }, globals: { company: {...} } }.
 */
export function contractJsonSchema(contract: DataContract): Record<string, unknown> {
  const root = obj();
  const item = obj();
  const globals = obj();
  root.properties.item = item;
  root.required.push('item');

  const container = (segments: string[]): Obj => {
    // segments like ["item", "children[]"] → item.properties.children.items
    let cur: Obj = segments[0] === 'item' ? item : (globals.properties[segments[0]] ??= obj());
    for (const s of segments.slice(1)) {
      const key = s.replace(/\[\]$/, '');
      if (key === 'children' && s.endsWith('[]')) {
        cur.properties.children ??= { type: 'array', items: obj() };
        cur = cur.properties.children.items;
      } else if (s.endsWith('[]')) {
        cur.properties[key] ??= { type: 'array', items: obj() };
        cur = cur.properties[key].items;
      } else {
        cur.properties[key] ??= obj();
        cur = cur.properties[key];
      }
    }
    return cur;
  };

  for (const f of contract.fields) {
    const segs = f.path.split(/\.(?![^[]*\])/).flatMap((s) => s.split('.'));
    if (f.path.endsWith('[]')) {
      const parent = container(segs.slice(0, -1));
      const key = segs[segs.length - 1].replace(/\[\]$/, '');
      parent.properties[key] ??= { type: 'array', items: obj() };
      if (f.required && !parent.required.includes(key)) parent.required.push(key);
      if (f.required) parent.properties[key].minItems = 1;
      continue;
    }
    const parent = container(segs.slice(0, -1));
    const key = segs[segs.length - 1];
    parent.properties[key] = { ...leafSchema(f.type), ...(f.description ? { description: f.description } : {}), ...(f.example ? { examples: [f.example] } : {}) };
    if (f.required && !parent.required.includes(key)) parent.required.push(key);
    if (segs[0] !== 'item' && !root.properties.globals) {
      root.properties.globals = globals;
    }
  }
  if (Object.keys(globals.properties).length) {
    root.properties.globals = globals;
    const req = Object.values(globals.properties).some((g: Obj) => g.required.length);
    if (req) {
      globals.required = Object.entries(globals.properties).filter(([, g]) => (g as Obj).required.length).map(([k]) => k);
      root.required.push('globals');
    }
  }
  const strip = (o: any): any => {
    if (!o || typeof o !== 'object') return o;
    if (Array.isArray(o)) return o.map(strip);
    const out: any = {};
    for (const [k, v] of Object.entries(o)) if (!(k === 'required' && Array.isArray(v) && !v.length)) out[k] = strip(v);
    return out;
  };
  return { $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'Email data', ...strip(root) };
}

// ---- validating data against the contract ----

export interface DataIssue {
  path: string;
  level: 'error' | 'warning';
  message: string;
  /** The message as a translatable template. */
  text?: Text;
}

const isEmptyValue = (fv: FieldValue | undefined) => !fv || (!String(fv.text ?? '').trim() && !fv.people?.length && !fv.files?.length && !fv.tags?.length && fv.number === undefined && fv.date === undefined);

function listOf(item: DataItem, src: DataSource | undefined, key: string): DataItem[] {
  if (key === 'children') return item.children ?? [];
  if (key === 'updates') return (item.updates ?? []).map((u) => ({ id: u.id, name: u.body, fields: {} }));
  if (item.related?.[key]) return item.related[key];
  return listItems(item.fields?.[key]);
}

/** name@host.tld, checked without a backtracking regular expression. */
function looksLikeEmail(v: string): boolean {
  if (/\s/.test(v)) return false;
  const parts = v.split('@');
  if (parts.length !== 2 || !parts[0]) return false;
  const dot = parts[1].lastIndexOf('.');
  return dot > 0 && dot < parts[1].length - 1;
}

function typeProblem(type: string, fv: FieldValue, path: string): Text | null {
  const t = String(fv.text ?? '').trim();
  if (!t) return null;
  if (['number', 'rating', 'progress'].includes(type) && fv.number === undefined && !/^-?[\d.,\s]+%?$/.test(t)) return tx('{path} should be a number, got "{value}".', { path, value: t });
  if (type === 'date' && !fv.date && isNaN(Date.parse(t))) return tx('{path} should be a date, got "{value}".', { path, value: t });
  if (type === 'email' && !looksLikeEmail(fv.email ?? t)) return tx('{path} should be an email address, got "{value}".', { path, value: t });
  return null;
}

/**
 * Check data against what the design needs. Plain JSON is converted the same
 * way renderJson does. Errors are required values that are missing or empty;
 * warnings are values of the wrong kind. Lists are checked item by item (up to
 * 20 problems per list).
 */
export function validateData(design: EmailDesign, data: RenderData | PlainData, opts: ContractOptions = {}): { ok: boolean; issues: DataIssue[]; contract: DataContract } {
  const contract = dataContract(design, opts);
  const rd: RenderData = isRenderData(data) ? data : fromPlainData(data as PlainData, { schema: opts.schema ?? null });
  const prefix = opts.tokenPrefix || 'item';
  const scope = rootScope({ ...rd, itemPrefixes: rd.itemPrefixes ?? [prefix] });
  const issues: DataIssue[] = [];
  const push = (path: string, level: DataIssue['level'], t: Text) => issues.push({ path, level, message: english(t), text: t });
  const listFields = new Map<string, ContractField[]>();
  for (const f of contract.fields) if (f.list && !f.path.endsWith('[]')) listFields.set(f.list, [...(listFields.get(f.list) ?? []), f]);

  const check = (f: ContractField, fv: FieldValue | undefined, label: string) => {
    if (isEmptyValue(fv)) {
      if (f.required) push(label, 'error', f.usedIn[0] ? tx('{path} is missing or empty (used in {where}).', { path: label, where: f.usedIn[0].whereText ?? f.usedIn[0].where }) : tx('{path} is missing or empty.', { path: label }));
      return;
    }
    const p = typeProblem(f.type, fv!, label);
    if (p) push(label, 'warning', p);
  };

  const walkList = (listPath: string, items: DataItem[], label: string) => {
    let n = 0;
    items.forEach((it, i) => {
      for (const f of listFields.get(listPath) ?? []) {
        if (n >= 20) return;
        const key = f.path.slice(listPath.length + 1);
        if (key.includes('[]')) continue;
        const before = issues.length;
        check(f, resolvePath({ item: it, root: rd }, key), `${label}[${i}].${key}`);
        n += issues.length - before;
      }
      // Nested lists ("item.children[].tags[]").
      for (const f of contract.fields) {
        if (f.path.endsWith('[]') && f.path.startsWith(listPath + '.') && !f.path.slice(listPath.length + 1).slice(0, -2).includes('[]')) {
          const key = f.path.slice(listPath.length + 1, -2);
          walkList(f.path, listOf(it, undefined, key), `${label}[${i}].${key}`);
        }
      }
    });
  };

  for (const f of contract.fields) {
    if (f.list) continue; // checked per list item
    if (f.path.endsWith('[]')) {
      const m = /^item\.([^.[\]]+)\[\]$/.exec(f.path);
      if (!m) continue;
      const items = listOf(rd.item, undefined, m[1]);
      if (!items.length && f.required) push(f.path, 'error', f.usedIn[0] ? tx('{list} has no entries (used in {where}).', { list: f.path.slice(0, -2), where: f.usedIn[0].whereText ?? f.usedIn[0].where }) : tx('{list} has no entries.', { list: f.path.slice(0, -2) }));
      walkList(f.path, items, f.path.slice(0, -2));
      continue;
    }
    check(f, resolvePath(scope, f.path.startsWith('item.') ? `${prefix}.${f.path.slice(5)}` : f.path), f.path);
  }
  return { ok: !issues.some((i) => i.level === 'error'), issues, contract };
}

/** Author notes on the contract by path (required, description, example, type). null removes a note. */
export function setDataRequirements(design: EmailDesign, input: { fields: Record<string, { required?: boolean; description?: string; example?: string; type?: string } | null> }): { design: EmailDesign } {
  const fields = { ...(design.contract?.fields ?? {}) };
  for (const [k, v] of Object.entries(input.fields)) {
    if (v === null) delete fields[k];
    else {
      const merged = { ...(fields[k] ?? {}), ...v };
      for (const key of Object.keys(merged) as (keyof typeof merged)[]) if (merged[key] === undefined || merged[key] === '') delete merged[key];
      if (Object.keys(merged).length) fields[k] = merged;
      else delete fields[k];
    }
  }
  return { design: { ...design, contract: Object.keys(fields).length ? { ...(design.contract ?? {}), fields } : undefined } };
}
