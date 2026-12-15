/**
 * Pure functions for linked (central) components inside a design. They work
 * on the design only; loading and saving versions is done through a store
 * (see mailblocks/library).
 */
import { z } from 'zod';
import { createRow, newId } from '../schema/defaults';
import type { Block, ComponentRef, EmailDesign, Row, RowGroup, VersionSpec } from '../schema/types';
import { BlockPropsSchemas, VersionSpecSchema } from '../schema/zod';
import { CreateResult, MailblocksError, Position, Result } from './functions';
import type { ComponentContent, Slot } from '../library/types';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

function checkSpec(version: VersionSpec): VersionSpec {
  const r = VersionSpecSchema.safeParse(version);
  if (!r.success) throw new MailblocksError('invalid_input', 'version must be "latest", a version number, "v3" or a tag name.');
  return r.data;
}

function rowAt(design: EmailDesign, rowId: string): number {
  const i = design.rows.findIndex((r) => r.id === rowId);
  if (i < 0) throw new MailblocksError('not_found', `No row with id "${rowId}".`);
  return i;
}

function linkedAt(design: EmailDesign, rowId: string): number {
  const i = rowAt(design, rowId);
  if (!design.rows[i].component) throw new MailblocksError('invalid_input', `Row "${rowId}" is not a linked component.`);
  return i;
}

function insertAt(design: EmailDesign, position: Position | undefined): number {
  const ids = design.rows.map((r) => r.id);
  if (position === undefined || position === 'end') return ids.length;
  if (position === 'start') return 0;
  if (typeof position === 'number') return Math.min(Math.max(0, position), ids.length);
  const ref = 'before' in position ? position.before : position.after;
  const i = ids.indexOf(ref);
  if (i < 0) throw new MailblocksError('invalid_position', `No row with id "${ref}".`);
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
  if (!count) throw new MailblocksError('not_found', `The design does not use component "${input.componentId}".`);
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

export interface ComponentUse {
  rowId: string;
  componentId: string;
  version: VersionSpec;
  overrides: Record<string, unknown>;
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
  rename: (id: string) => string = (id) => newId(id.split('_')[0] || 'n')
): { rows: Row[]; groups: Record<string, RowGroup>; warnings: string[] } {
  const warnings: string[] = [];
  const rows: Row[] = clone(content.rows);
  const slots = new Map<string, Slot>((content.slots ?? []).map((s) => [s.id, s]));
  for (const [slotId, value] of Object.entries(overrides)) {
    const slot = slots.get(slotId);
    if (!slot) {
      warnings.push(`Unknown slot "${slotId}".`);
      continue;
    }
    const block = rows.flatMap((r) => r.columns.flatMap((c) => c.blocks)).find((b) => b.id === slot.blockId);
    if (!block) {
      warnings.push(`Slot "${slotId}" points at a missing block.`);
      continue;
    }
    const schema = (BlockPropsSchemas as Record<string, z.ZodObject<any>>)[block.type];
    const ok = schema?.partial().safeParse({ [slot.prop]: value });
    if (!ok?.success) {
      warnings.push(`Slot "${slotId}": value doesn't fit ${block.type}.${slot.prop}.`);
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
  if (!input.rowIds.length) throw new MailblocksError('invalid_input', 'rowIds is empty.');
  const idx = input.rowIds.map((id) => rowAt(design, id)).sort((a, b) => a - b);
  if (idx.some((v, k) => k > 0 && v !== idx[k - 1] + 1)) throw new MailblocksError('not_allowed', 'Component rows must be next to each other.');
  const rows: Row[] = clone(idx.map((k) => design.rows[k]));
  if (rows.some((r) => r.component)) throw new MailblocksError('not_allowed', 'A component cannot contain linked components yet. Detach them first.');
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
    if (!blockIds.has(s.blockId)) throw new MailblocksError('invalid_input', `Slot "${s.id}" points at block "${s.blockId}", which is not in these rows.`);
  }
  return { rows, ...(Object.keys(groups).length ? { groups } : {}), slots: input.slots ?? [] };
}

/** Replace rows (next to each other) with one linked row, e.g. right after saving them as a component. */
export function linkRows(design: EmailDesign, input: { rowIds: string[]; componentId: string; version?: VersionSpec }): CreateResult {
  const idx = input.rowIds.map((id) => rowAt(design, id)).sort((a, b) => a - b);
  if (idx.some((v, k) => k > 0 && v !== idx[k - 1] + 1)) throw new MailblocksError('not_allowed', 'Rows must be next to each other.');
  const row = makeComponentRow({ componentId: input.componentId, version: input.version ?? 'latest' });
  const rows = [...design.rows];
  rows.splice(idx[0], idx.length, row);
  const used = new Set(rows.map((r) => r.group).filter(Boolean));
  const groups = Object.fromEntries(Object.entries(design.groups ?? {}).filter(([g]) => used.has(g)));
  return { design: { ...design, rows, groups }, id: row.id };
}
