import type { CreateResult, Position, Result } from "../types/api";
import type { Block, ComponentRef, EmailDesign, Row, RowGroup, VersionSpec } from "../types/design";
import type { ComponentContent, ComponentUse, Slot } from "../types/library";
import * as z from 'zod';
import { createRow, newId } from '../schema/defaults';
import { BlockPropsSchemas, VersionSpecSchema } from '../schema/zod';
import { MailblocksError, createDesign } from './functions';
import { setContent } from './content';
import { ErrorText, WarningText } from '../catalog';
import { ErrorCode, Edge } from '../types/enums';
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

function checkSpec(version: VersionSpec): VersionSpec {
  const r = VersionSpecSchema.safeParse(version);
  if (!r.success) throw new MailblocksError(ErrorCode.InvalidInput, ErrorText.badVersionSpec());
  return r.data;
}

function rowAt(design: EmailDesign, rowId: string): number {
  const i = design.rows.findIndex((r) => r.id === rowId);
  if (i < 0) throw new MailblocksError(ErrorCode.NotFound, ErrorText.noRow(rowId));
  return i;
}

function linkedAt(design: EmailDesign, rowId: string): number {
  const i = rowAt(design, rowId);
  if (!design.rows[i].component) throw new MailblocksError(ErrorCode.InvalidInput, ErrorText.notLinkedRow(rowId));
  return i;
}

function insertAt(design: EmailDesign, position: Position | undefined): number {
  const ids = design.rows.map((r) => r.id);
  if (position === undefined || position === Edge.End) return ids.length;
  if (position === 'start') return 0;
  if (typeof position === 'number') return Math.min(Math.max(0, position), ids.length);
  const ref = 'before' in position ? position.before : position.after;
  const i = ids.indexOf(ref);
  if (i < 0) throw new MailblocksError(ErrorCode.InvalidPosition, ErrorText.noRow(ref));
  return 'before' in position ? i : i + 1;
}

/** A placeholder row that stands for a component. */
export function makeComponentRow(ref: ComponentRef): Row {
  const row = createRow([1]);
  row.component = { componentId: ref.componentId, version: checkSpec(ref.version ?? 'latest'), ...(ref.overrides ? { overrides: { ...ref.overrides } } : {}) };
  return row;
}

/** Add a linked component to a design. version defaults to "latest". */
export function insertComponent(
  design: EmailDesign,
  input: { componentId: string; version?: VersionSpec; overrides?: Record<string, unknown>; position?: Position }
): CreateResult {
  const row = makeComponentRow({ componentId: input.componentId, version: input.version ?? 'latest', overrides: input.overrides });
  const rows = [...design.rows];
  rows.splice(insertAt(design, input.position), 0, row);
  return { design: { ...design, rows }, id: row.id };
}

/** Choose which version one linked row uses: "latest", 3, "v3" or a tag. */
export function setComponentVersion(design: EmailDesign, input: { rowId: string; version: VersionSpec }): Result {
  const i = linkedAt(design, input.rowId);
  const rows = [...design.rows];
  rows[i] = { ...rows[i], component: { ...rows[i].component!, version: checkSpec(input.version) } };
  return { design: { ...design, rows } };
}

/** Choose the version for every linked row of one component in this design. */
export function setComponentVersionEverywhere(design: EmailDesign, input: { componentId: string; version: VersionSpec }): Result & { count: number } {
  const v = checkSpec(input.version);
  let count = 0;
  const rows = design.rows.map((r) => (r.component?.componentId === input.componentId ? (count++, { ...r, component: { ...r.component, version: v } }) : r));
  if (!count) throw new MailblocksError(ErrorCode.NotFound, ErrorText.componentNotUsed(input.componentId));
  return { design: { ...design, rows }, count };
}

/** Set slot values on a linked row. Merged with the current ones unless replace is true; null clears a slot. */
export function setComponentOverrides(design: EmailDesign, input: { rowId: string; overrides: Record<string, unknown>; replace?: boolean }): Result {
  const i = linkedAt(design, input.rowId);
  const cur = input.replace ? {} : { ...(design.rows[i].component!.overrides ?? {}) };
  for (const [k, v] of Object.entries(input.overrides)) {
    if (v === null) delete cur[k];
    else cur[k] = v;
  }
  const rows = [...design.rows];
  rows[i] = { ...rows[i], component: { ...rows[i].component!, overrides: cur } };
  return { design: { ...design, rows } };
}

/** Every linked component in a design, in order. */
export function listComponentRefs(design: EmailDesign): ComponentUse[] {
  return design.rows.filter((r) => r.component).map((r) => ({ rowId: r.id, componentId: r.component!.componentId, version: r.component!.version, overrides: { ...(r.component!.overrides ?? {}) } }));
}

/**
 * The component's rows with slot values applied and every id rewritten by
 * `rename`, ready to place in a design. Invalid slot values are skipped and
 * reported.
 */
export function instantiate(
  content: ComponentContent,
  overrides: Record<string, unknown> = {},
  rename: (id: string) => string = (id) => newId(id.split('_')[0] || 'n'),
  language?: string | null
): { rows: Row[]; groups: Record<string, RowGroup>; warnings: string[] } {
  const warnings: string[] = [];
  let rows: Row[] = clone(content.rows);
  const translated = (language && content.translations?.[language]) || null;
  if (translated) rows = translateRows(rows, content.groups, translated);
  const slots = new Map<string, Slot>((content.slots ?? []).map((s) => [s.id, s]));
  for (const [slotId, value] of Object.entries(overrides)) {
    const slot = slots.get(slotId);
    if (!slot) {
      warnings.push(WarningText.unknownSlot(slotId));
      continue;
    }
    // A template's override is written in the main language; the component's own translation wins in other languages.
    if (translated && `${slot.blockId}.${slot.prop}` in translated) continue;
    const block = rows.flatMap((r) => r.columns.flatMap((c) => c.blocks)).find((b) => b.id === slot.blockId);
    if (!block) {
      warnings.push(WarningText.slotMissingBlock(slotId));
      continue;
    }
    const schema = (BlockPropsSchemas as Record<string, z.ZodObject<any>>)[block.type];
    const ok = schema?.partial().safeParse({ [slot.prop]: value });
    if (!ok?.success) {
      warnings.push(WarningText.slotValueMismatch(slotId, `${block.type}.${slot.prop}`));
      continue;
    }
    (block.props as unknown as Record<string, unknown>)[slot.prop] = value;
  }
  const groupIds = new Map<string, string>();
  const groups: Record<string, RowGroup> = {};
  for (const [gid, g] of Object.entries(content.groups ?? {})) {
    const nid = rename(gid);
    groupIds.set(gid, nid);
    groups[nid] = { ...clone(g), id: nid };
  }
  const out = rows.map((r) => ({
    ...r,
    id: rename(r.id),
    group: r.group ? groupIds.get(r.group) ?? null : r.group,
    columns: r.columns.map((c) => ({ ...c, id: rename(c.id), blocks: c.blocks.map((b) => ({ ...b, id: rename(b.id) }) as Block) })),
  }));
  return { rows: out, groups, warnings };
}

/** Swap a linked row for an editable copy of the component (given the version's content). */
export function detachComponent(design: EmailDesign, input: { rowId: string; content: ComponentContent }): Result & { rowIds: string[]; warnings: string[] } {
  const i = linkedAt(design, input.rowId);
  const ref = design.rows[i];
  const inst = instantiate(input.content, ref.component!.overrides);
  const outer = ref.group;
  const placed = inst.rows.map((r) => ({ ...r, group: r.group ?? outer ?? null }));
  const rows = [...design.rows];
  rows.splice(i, 1, ...placed);
  return { design: { ...design, rows, groups: { ...(design.groups ?? {}), ...inst.groups } }, rowIds: placed.map((r) => r.id), warnings: inst.warnings };
}

/**
 * Take rows from a design as component content (to save as a new component
 * version). Rows must be next to each other; groups fully inside them come along.
 */
export function componentFromRows(design: EmailDesign, input: { rowIds: string[]; slots?: Slot[] }): ComponentContent {
  if (!input.rowIds.length) throw new MailblocksError(ErrorCode.InvalidInput, ErrorText.rowIdsEmpty());
  const idx = input.rowIds.map((id) => rowAt(design, id)).sort((a, b) => a - b);
  if (idx.some((v, k) => k > 0 && v !== idx[k - 1] + 1)) throw new MailblocksError(ErrorCode.NotAllowed, ErrorText.componentRowsNotAdjacent());
  const rows: Row[] = clone(idx.map((k) => design.rows[k]));
  if (rows.some((r) => r.component)) throw new MailblocksError(ErrorCode.NotAllowed, ErrorText.nestedComponents());
  const groups: Record<string, RowGroup> = {};
  for (const r of rows) {
    if (!r.group) continue;
    const all = design.rows.filter((x) => x.group === r.group).length;
    const inside = rows.filter((x) => x.group === r.group).length;
    if (all === inside && design.groups?.[r.group]) groups[r.group] = clone(design.groups[r.group]);
    else r.group = null;
  }
  const blockIds = new Set(rows.flatMap((r) => r.columns.flatMap((c) => c.blocks.map((b) => b.id))));
  for (const s of input.slots ?? []) {
    if (!blockIds.has(s.blockId)) throw new MailblocksError(ErrorCode.InvalidInput, ErrorText.slotOutsideRows(s.id, s.blockId));
  }
  // The rows' language versions travel with them, so linking doesn't lose them.
  const translations: Record<string, Record<string, unknown>> = {};
  for (const [language, v] of Object.entries(design.translations ?? {})) {
    const mine = Object.entries(v.content).filter(([k, t]) => blockIds.has(k.split('.')[0]) && t.text !== undefined && t.text !== null && t.text !== '');
    if (mine.length) translations[language] = Object.fromEntries(mine.map(([k, t]) => [k, t.text]));
  }
  return { rows, ...(Object.keys(groups).length ? { groups } : {}), slots: input.slots ?? [], ...(Object.keys(translations).length ? { translations } : {}) };
}

/** Replace rows (next to each other) with one linked row, e.g. right after saving them as a component. */
export function linkRows(design: EmailDesign, input: { rowIds: string[]; componentId: string; version?: VersionSpec }): CreateResult {
  const idx = input.rowIds.map((id) => rowAt(design, id)).sort((a, b) => a - b);
  if (idx.some((v, k) => k > 0 && v !== idx[k - 1] + 1)) throw new MailblocksError(ErrorCode.NotAllowed, ErrorText.rowsNotAdjacent());
  // The linked row keeps the first row's id, so history and diffs see one row that became a link.
  const row = { ...makeComponentRow({ componentId: input.componentId, version: input.version ?? 'latest' }), id: design.rows[idx[0]].id };
  const gone = new Set(idx.flatMap((k) => design.rows[k].columns.flatMap((c) => c.blocks.map((b) => b.id))));
  const rows = [...design.rows];
  rows.splice(idx[0], idx.length, row);
  const used = new Set(rows.map((r) => r.group).filter(Boolean));
  const groups = Object.fromEntries(Object.entries(design.groups ?? {}).filter(([g]) => used.has(g)));
  // Their translations now live in the component (componentFromRows copies them); drop the template's copies.
  let translations = design.translations;
  if (translations) {
    translations = Object.fromEntries(
      Object.entries(translations).map(([l, v]) => [l, { ...v, content: Object.fromEntries(Object.entries(v.content).filter(([k]) => !gone.has(k.split('.')[0]))) }])
    );
  }
  return { design: { ...design, rows, groups, ...(translations ? { translations } : {}) }, id: row.id };
}

/** Component rows with one language's words, links and images written in (as localizeDesign does for a template). */
function translateRows(rows: Row[], groups: Record<string, RowGroup> | undefined, content: Record<string, unknown>): Row[] {
  const host = { ...createDesign().design, rows, groups: groups ?? {} } as EmailDesign;
  try {
    return setContent(host, { content }).design.rows;
  } catch {
    // A translation that no longer fits its field: write the ones that do, one by one.
    let d = host;
    for (const [k, v] of Object.entries(content)) {
      try {
        d = setContent(d, { content: { [k]: v } }).design;
      } catch {
        /* skip */
      }
    }
    return d.rows;
  }
}
