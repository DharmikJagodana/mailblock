/**
 * The functional interface: small, pure functions that each make one change to
 * a design and return a new design. They never mutate their input, check every
 * argument, and throw a MailblocksError with a code and a readable message when
 * something is wrong. The editor, an MCP server, a REST API or a script can all
 * call them directly.
 *
 * Conventions
 * - Every change function takes (design, input) and returns { design } plus
 *   the id it created, if any: { design, id }.
 * - Positions are final indexes: position 0 puts the node first; "end" (the
 *   default) puts it last; { before: id } / { after: id } place it next to a
 *   sibling.
 * - Partial props are merged over the type's defaults, so callers only send
 *   what they want to change.
 */
import { z } from 'zod';
import {
  cloneWithNewIds,
  createBlock,
  createColumn,
  createDesign as baseDesign,
  createRow,
  defaultBody,
  defaultColumnProps,
  defaultProps,
  defaultRowProps,
  newId,
} from '../schema/defaults';
import { fixGroupContiguity, rowRuns } from '../schema/ops';
import type { Block, BlockType, BodyProps, Column, ColumnProps, Condition, Device, EmailDesign, RepeatSpec, Row, RowGroup, RowProps } from '../schema/types';
import { BlockPropsSchemas, BodyPropsSchema, ColumnPropsSchema, ConditionSchema, DesignSchema, RepeatSpecSchema, RowPropsSchema } from '../schema/zod';

// ---------------------------------------------------------------- basics

export type ErrorCode = 'not_found' | 'invalid_input' | 'invalid_position' | 'not_allowed';

export class MailblocksError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = 'MailblocksError';
  }
}

export type Position = number | 'start' | 'end' | { before: string } | { after: string };

export interface Result {
  design: EmailDesign;
}
export interface CreateResult extends Result {
  /** Id of the row, column, block or group that was created. */
  id: string;
}

export interface Visibility {
  condition?: Condition | null;
  hideOn?: Device | null;
}

/** A block to create: its type plus only the props you want to change from the defaults. */
export interface BlockInput extends Visibility {
  type: BlockType;
  props?: Record<string, unknown>;
  locked?: boolean;
  /** Theme variant, e.g. "outline" or "h2". */
  variant?: string | null;
}

/** A row to create. `columns` is the ratio list ([1,1] = two halves) or a count. */
export interface RowInput extends Visibility {
  columns?: number[] | number;
  /** Blocks per column, left to right. */
  blocks?: BlockInput[][];
  props?: Partial<RowProps>;
  name?: string;
  repeat?: RepeatSpec | null;
  locked?: boolean;
  /** Theme variant ("hero", "padded") and surface ("muted", "inverse", "brand"). */
  variant?: string | null;
  surface?: string | null;
}

// Returns the parsed value loosely typed: Zod allows theme tokens ("{size.lg}") where the TS types say number.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function check(schema: z.ZodTypeAny, value: unknown, what: string): any {
  const r = schema.safeParse(value);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${[what, ...i.path].join('.')}: ${i.message}`).join('; ');
    throw new MailblocksError('invalid_input', msg, r.error.issues);
  }
  return r.data;
}

const visibilityOf = (v: Visibility) => {
  const out: Visibility = {};
  if (v.condition !== undefined) out.condition = v.condition === null ? null : check(ConditionSchema, v.condition, 'condition');
  if (v.hideOn !== undefined) out.hideOn = v.hideOn;
  return out;
};

function resolveIndex(position: Position | undefined, ids: string[], what: string, ignoreId?: string): number {
  const list = ignoreId ? ids.filter((x) => x !== ignoreId) : ids;
  if (position === undefined || position === 'end') return list.length;
  if (position === 'start') return 0;
  if (typeof position === 'number') {
    if (!Number.isInteger(position) || position < 0) throw new MailblocksError('invalid_position', `Position must be a whole number from 0, got ${position}.`);
    return Math.min(position, list.length);
  }
  const ref = 'before' in position ? position.before : position.after;
  const i = list.indexOf(ref);
  if (i < 0) throw new MailblocksError('invalid_position', `No ${what} with id "${ref}" at this level.`);
  return 'before' in position ? i : i + 1;
}

function cells(columns: RowInput['columns']): number[] {
  if (columns === undefined) return [1];
  const c = typeof columns === 'number' ? Array.from({ length: columns }, () => 1) : columns;
  if (!c.length || c.length > 4 || c.some((n) => !(n > 0))) throw new MailblocksError('invalid_input', 'A row has 1 to 4 columns with positive ratios, e.g. [1], [1,1] or [1,2].');
  return [...c];
}

// ---------------------------------------------------------------- building nodes

/** Make a block from a type and partial props, without adding it to a design. */
export function makeBlock(input: BlockInput): Block {
  const schema = (BlockPropsSchemas as Record<string, z.ZodObject<any>>)[input.type];
  if (!schema) throw new MailblocksError('invalid_input', `Unknown block type "${input.type}". Use one of: ${Object.keys(BlockPropsSchemas).join(', ')}.`);
  const props = check(schema.partial(), input.props ?? {}, 'props');
  const block = createBlock(input.type, props as never) as Block;
  return { ...block, ...visibilityOf(input), ...(input.locked !== undefined ? { locked: input.locked } : {}), ...(input.variant ? { variant: input.variant } : {}) } as Block;
}

/** Make a row from a spec, without adding it to a design. */
export function makeRow(input: RowInput = {}): Row {
  const c = cells(input.columns);
  if (input.blocks && input.blocks.length > c.length) throw new MailblocksError('invalid_input', `blocks has ${input.blocks.length} columns but the row has ${c.length}.`);
  const row = createRow(
    c,
    c.map((_, i) => (input.blocks?.[i] ?? []).map(makeBlock))
  );
  row.props = { ...defaultRowProps(), ...check(RowPropsSchema.partial(), input.props ?? {}, 'props') };
  if (input.name !== undefined) row.name = input.name;
  if (input.repeat !== undefined) row.repeat = input.repeat === null ? null : check(RepeatSpecSchema, input.repeat, 'repeat');
  if (input.locked !== undefined) row.locked = input.locked;
  if (input.variant) row.variant = input.variant;
  if (input.surface) row.surface = input.surface;
  return { ...row, ...visibilityOf(input) };
}

// ---------------------------------------------------------------- design

/** A new, empty design. */
export function createDesign(input: { body?: Partial<BodyProps>; rows?: RowInput[] } = {}): Result {
  const d = baseDesign((input.rows ?? []).map(makeRow));
  d.body = { ...defaultBody(), ...check(BodyPropsSchema.partial(), input.body ?? {}, 'body') };
  return { design: d };
}

/** Check a whole design against the format. Throws with every problem listed. */
export function assertValidDesign(design: unknown): EmailDesign {
  return check(DesignSchema, design, 'design') as unknown as EmailDesign;
}

/** Change email-wide settings: width, colours, font, preheader, dark mode... */
export function updateBody(design: EmailDesign, input: { props: Partial<BodyProps> }): Result {
  return { design: { ...design, body: { ...design.body, ...check(BodyPropsSchema.partial(), input.props, 'props') } } };
}

// ---------------------------------------------------------------- rows

function rowIndex(design: EmailDesign, rowId: string): number {
  const i = design.rows.findIndex((r) => r.id === rowId);
  if (i < 0) throw new MailblocksError('not_found', `No row with id "${rowId}".`);
  return i;
}

export function getRow(design: EmailDesign, input: { rowId: string }): Row {
  return design.rows[rowIndex(design, input.rowId)];
}

/** Add a row. A row placed between two rows of the same repeating group joins that group. */
export function addRow(design: EmailDesign, input: { row?: RowInput; position?: Position } = {}): CreateResult {
  const row = makeRow(input.row);
  const at = resolveIndex(input.position, design.rows.map((r) => r.id), 'row');
  const rows = [...design.rows];
  const prev = rows[at - 1]?.group;
  if (prev && rows[at]?.group === prev) row.group = prev;
  rows.splice(at, 0, row);
  return { design: { ...design, rows }, id: row.id };
}

export function removeRow(design: EmailDesign, input: { rowId: string }): Result {
  rowIndex(design, input.rowId);
  return { design: dropEmptyGroups({ ...design, rows: design.rows.filter((r) => r.id !== input.rowId) }) };
}

/** Replace a row's layout and content with a new one. The row keeps its id, place and group. */
export function replaceRow(design: EmailDesign, input: { rowId: string; row: RowInput }): Result {
  const i = rowIndex(design, input.rowId);
  const old = design.rows[i];
  const fresh = makeRow(input.row);
  const rows = [...design.rows];
  rows[i] = { ...fresh, id: old.id, group: old.group };
  return { design: { ...design, rows } };
}

/** Change a row's settings. Only the keys you pass change. */
export function updateRow(
  design: EmailDesign,
  input: { rowId: string; props?: Partial<RowProps>; name?: string; repeat?: RepeatSpec | null; locked?: boolean } & Visibility
): Result {
  const i = rowIndex(design, input.rowId);
  const r = design.rows[i];
  const next: Row = { ...r, ...visibilityOf(input) };
  if (input.props) next.props = { ...r.props, ...check(RowPropsSchema.partial(), input.props, 'props') };
  if (input.name !== undefined) next.name = input.name;
  if (input.locked !== undefined) next.locked = input.locked;
  if (input.repeat !== undefined) next.repeat = input.repeat === null ? null : check(RepeatSpecSchema, input.repeat, 'repeat');
  const rows = [...design.rows];
  rows[i] = next;
  return { design: { ...design, rows } };
}

/**
 * Move a row. It stays in its group while it lands next to a row of that group,
 * joins a group when it lands between two of its rows, and otherwise leaves it.
 */
export function moveRow(design: EmailDesign, input: { rowId: string; position: Position }): Result {
  const i = rowIndex(design, input.rowId);
  const row = design.rows[i];
  const rest = design.rows.filter((r) => r.id !== row.id);
  const at = resolveIndex(input.position, design.rows.map((r) => r.id), 'row', row.id);
  const before = rest[at - 1]?.group;
  const sameGroup = before && rest[at]?.group === before ? before : row.group && (rest[at - 1]?.group === row.group || rest[at]?.group === row.group) ? row.group : null;
  rest.splice(at, 0, { ...row, group: sameGroup ?? null });
  return { design: dropEmptyGroups(fixGroupContiguity({ ...design, rows: rest })) };
}

/** Copy a row (new ids). Goes right after the original unless a position is given. */
export function duplicateRow(design: EmailDesign, input: { rowId: string; position?: Position }): CreateResult {
  const i = rowIndex(design, input.rowId);
  const copy = cloneWithNewIds(design.rows[i]);
  const rows = [...design.rows];
  const at = input.position === undefined ? i + 1 : resolveIndex(input.position, rows.map((r) => r.id), 'row');
  rows.splice(at, 0, copy);
  return { design: fixGroupContiguity({ ...design, rows }), id: copy.id };
}

// ---------------------------------------------------------------- columns

function locateColumn(design: EmailDesign, columnId: string) {
  for (let ri = 0; ri < design.rows.length; ri++) {
    const ci = design.rows[ri].columns.findIndex((c) => c.id === columnId);
    if (ci >= 0) return { ri, ci, row: design.rows[ri], column: design.rows[ri].columns[ci] };
  }
  throw new MailblocksError('not_found', `No column with id "${columnId}".`);
}

function setRow(design: EmailDesign, ri: number, row: Row): EmailDesign {
  const rows = [...design.rows];
  rows[ri] = row;
  return { ...design, rows };
}

export function getColumn(design: EmailDesign, input: { columnId: string }): Column & { rowId: string; width: number } {
  const { row, column, ci } = locateColumn(design, input.columnId);
  return { ...column, rowId: row.id, width: row.cells[ci] };
}

/** Add a column to a row (up to 4). `width` is its ratio against the others (default 1). */
export function addColumn(
  design: EmailDesign,
  input: { rowId: string; width?: number; position?: Position; props?: Partial<ColumnProps>; blocks?: BlockInput[] }
): CreateResult {
  const ri = rowIndex(design, input.rowId);
  const row = design.rows[ri];
  if (row.columns.length >= 4) throw new MailblocksError('not_allowed', 'A row has at most 4 columns.');
  const width = input.width ?? 1;
  if (!(width > 0)) throw new MailblocksError('invalid_input', 'width must be a positive ratio.');
  const col = createColumn((input.blocks ?? []).map(makeBlock));
  col.props = { ...defaultColumnProps(), ...check(ColumnPropsSchema.partial(), input.props ?? {}, 'props') };
  const at = resolveIndex(input.position, row.columns.map((c) => c.id), 'column');
  const columns = [...row.columns];
  const c = [...row.cells];
  columns.splice(at, 0, col);
  c.splice(at, 0, width);
  return { design: setRow(design, ri, { ...row, columns, cells: c }), id: col.id };
}

/**
 * Remove a column. Its blocks are deleted, or moved into a neighbour with
 * keepBlocks. The last column of a row can't be removed: remove the row.
 */
export function removeColumn(design: EmailDesign, input: { columnId: string; keepBlocks?: boolean }): Result {
  const { ri, ci, row, column } = locateColumn(design, input.columnId);
  if (row.columns.length === 1) throw new MailblocksError('not_allowed', 'This is the row\'s only column. Remove the row instead.');
  const columns = row.columns.filter((_, i) => i !== ci);
  if (input.keepBlocks && column.blocks.length) {
    const t = Math.max(0, ci - 1);
    columns[t] = { ...columns[t], blocks: ci === 0 ? [...column.blocks, ...columns[t].blocks] : [...columns[t].blocks, ...column.blocks] };
  }
  return { design: setRow(design, ri, { ...row, columns, cells: row.cells.filter((_, i) => i !== ci) }) };
}

/** Change a column's style (background, padding, border, radius, vertical align) and/or its width ratio. */
export function updateColumn(design: EmailDesign, input: { columnId: string; props?: Partial<ColumnProps>; width?: number }): Result {
  const { ri, ci, row, column } = locateColumn(design, input.columnId);
  const columns = [...row.columns];
  columns[ci] = { ...column, props: { ...column.props, ...check(ColumnPropsSchema.partial(), input.props ?? {}, 'props') } };
  const c = [...row.cells];
  if (input.width !== undefined) {
    if (!(input.width > 0)) throw new MailblocksError('invalid_input', 'width must be a positive ratio.');
    c[ci] = input.width;
  }
  return { design: setRow(design, ri, { ...row, columns, cells: c }) };
}

/** Replace a column's blocks and style. The column keeps its id and width. */
export function replaceColumn(design: EmailDesign, input: { columnId: string; blocks: BlockInput[]; props?: Partial<ColumnProps> }): Result {
  const { ri, ci, row, column } = locateColumn(design, input.columnId);
  const columns = [...row.columns];
  columns[ci] = { id: column.id, props: { ...defaultColumnProps(), ...check(ColumnPropsSchema.partial(), input.props ?? {}, 'props') }, blocks: input.blocks.map(makeBlock) };
  return { design: setRow(design, ri, { ...row, columns }) };
}

/** Set all column widths of a row at once, e.g. [1,2] for a third and two thirds. */
export function setColumnWidths(design: EmailDesign, input: { rowId: string; widths: number[] }): Result {
  const ri = rowIndex(design, input.rowId);
  const row = design.rows[ri];
  if (input.widths.length !== row.columns.length) throw new MailblocksError('invalid_input', `The row has ${row.columns.length} columns; give ${row.columns.length} widths. Use addColumn or removeColumn to change the count.`);
  if (input.widths.some((w) => !(w > 0))) throw new MailblocksError('invalid_input', 'Widths must be positive ratios.');
  return { design: setRow(design, ri, { ...row, cells: [...input.widths] }) };
}

/** Move a column within its row, or into another row (which must have room). */
export function moveColumn(design: EmailDesign, input: { columnId: string; rowId?: string; position: Position }): Result {
  const src = locateColumn(design, input.columnId);
  const width = src.row.cells[src.ci];
  const targetRowId = input.rowId ?? src.row.id;
  if (targetRowId !== src.row.id && src.row.columns.length === 1) throw new MailblocksError('not_allowed', 'Can\'t move a row\'s only column out of it.');
  let d = setRow(design, src.ri, { ...src.row, columns: src.row.columns.filter((_, i) => i !== src.ci), cells: src.row.cells.filter((_, i) => i !== src.ci) });
  const ti = rowIndex(d, targetRowId);
  const t = d.rows[ti];
  if (t.columns.length >= 4) throw new MailblocksError('not_allowed', 'The target row already has 4 columns.');
  const at = resolveIndex(input.position, t.columns.map((c) => c.id), 'column');
  const columns = [...t.columns];
  const c = [...t.cells];
  columns.splice(at, 0, src.column);
  c.splice(at, 0, width);
  d = setRow(d, ti, { ...t, columns, cells: c });
  return { design: d };
}

// ---------------------------------------------------------------- blocks

function locateBlock(design: EmailDesign, blockId: string) {
  for (let ri = 0; ri < design.rows.length; ri++) {
    const row = design.rows[ri];
    for (let ci = 0; ci < row.columns.length; ci++) {
      const bi = row.columns[ci].blocks.findIndex((b) => b.id === blockId);
      if (bi >= 0) return { ri, ci, bi, row, column: row.columns[ci], block: row.columns[ci].blocks[bi] };
    }
  }
  throw new MailblocksError('not_found', `No block with id "${blockId}".`);
}

function setColumnBlocks(design: EmailDesign, ri: number, ci: number, blocks: Block[]): EmailDesign {
  const row = design.rows[ri];
  const columns = [...row.columns];
  columns[ci] = { ...columns[ci], blocks };
  return setRow(design, ri, { ...row, columns });
}

export function getBlock(design: EmailDesign, input: { blockId: string }): Block & { rowId: string; columnId: string } {
  const { block, row, column } = locateBlock(design, input.blockId);
  return { ...block, rowId: row.id, columnId: column.id };
}

/** Add a block to a column. */
export function addBlock(design: EmailDesign, input: { columnId: string; block: BlockInput; position?: Position }): CreateResult {
  const { ri, ci, column } = locateColumn(design, input.columnId);
  const block = makeBlock(input.block);
  const at = resolveIndex(input.position, column.blocks.map((b) => b.id), 'block');
  const blocks = [...column.blocks];
  blocks.splice(at, 0, block);
  return { design: setColumnBlocks(design, ri, ci, blocks), id: block.id };
}

export function removeBlock(design: EmailDesign, input: { blockId: string }): Result {
  const { ri, ci, column } = locateBlock(design, input.blockId);
  return { design: setColumnBlocks(design, ri, ci, column.blocks.filter((b) => b.id !== input.blockId)) };
}

/** Swap a block for a new one (any type). It keeps its id and place. */
export function replaceBlock(design: EmailDesign, input: { blockId: string; block: BlockInput }): Result {
  const { ri, ci, bi, column, block: old } = locateBlock(design, input.blockId);
  const blocks = [...column.blocks];
  blocks[bi] = { ...makeBlock(input.block), id: old.id };
  return { design: setColumnBlocks(design, ri, ci, blocks) };
}

/** Change a block's props (merged), visibility or lock. Its type stays; use replaceBlock to change type. */
export function updateBlock(design: EmailDesign, input: { blockId: string; props?: Record<string, unknown>; locked?: boolean } & Visibility): Result {
  const { ri, ci, bi, column, block } = locateBlock(design, input.blockId);
  const schema = (BlockPropsSchemas as Record<string, z.ZodObject<any>>)[block.type];
  const props = input.props ? { ...block.props, ...check(schema.partial(), input.props, 'props') } : block.props;
  const next = { ...block, ...visibilityOf(input), props } as Block;
  if (input.locked !== undefined) next.locked = input.locked;
  const blocks = [...column.blocks];
  blocks[bi] = next;
  return { design: setColumnBlocks(design, ri, ci, blocks) };
}

/** Move a block within its column or into another column. */
export function moveBlock(design: EmailDesign, input: { blockId: string; columnId?: string; position: Position }): Result {
  const src = locateBlock(design, input.blockId);
  let d = setColumnBlocks(design, src.ri, src.ci, src.column.blocks.filter((b) => b.id !== src.block.id));
  const t = locateColumn(d, input.columnId ?? src.column.id);
  const at = resolveIndex(input.position, t.column.blocks.map((b) => b.id), 'block');
  const blocks = [...t.column.blocks];
  blocks.splice(at, 0, src.block);
  d = setColumnBlocks(d, t.ri, t.ci, blocks);
  return { design: d };
}

/** Copy a block (new id). Goes right after the original unless a position is given. */
export function duplicateBlock(design: EmailDesign, input: { blockId: string; position?: Position }): CreateResult {
  const { ri, ci, bi, column, block } = locateBlock(design, input.blockId);
  const copy = cloneWithNewIds(block);
  const blocks = [...column.blocks];
  const at = input.position === undefined ? bi + 1 : resolveIndex(input.position, blocks.map((b) => b.id), 'block');
  blocks.splice(at, 0, copy);
  return { design: setColumnBlocks(design, ri, ci, blocks), id: copy.id };
}

// ---------------------------------------------------------------- repeating groups

function dropEmptyGroups(design: EmailDesign): EmailDesign {
  if (!design.groups) return design;
  const used = new Set(design.rows.map((r) => r.group).filter(Boolean) as string[]);
  const groups = Object.fromEntries(Object.entries(design.groups).filter(([id]) => used.has(id)));
  return { ...design, groups };
}

/**
 * Group rows so they repeat together, e.g. three rows per product. The rows
 * must be next to each other. `repeat` says which array to repeat over.
 */
export function createGroup(
  design: EmailDesign,
  input: { rowIds: string[]; name?: string; repeat?: RepeatSpec | null; gap?: number } & Visibility
): CreateResult {
  if (!input.rowIds.length) throw new MailblocksError('invalid_input', 'rowIds is empty.');
  const idx = input.rowIds.map((id) => rowIndex(design, id)).sort((a, b) => a - b);
  if (idx.some((v, i) => i > 0 && v !== idx[i - 1] + 1)) throw new MailblocksError('not_allowed', 'Rows in a group must be next to each other. Move them together first.');
  if (idx.some((i) => design.rows[i].group)) throw new MailblocksError('not_allowed', 'One of these rows is already in a group. Ungroup it first.');
  const id = newId('g');
  const group: RowGroup = {
    id,
    name: input.name ?? 'Repeating group',
    repeat: input.repeat === undefined ? { source: { kind: 'children' }, filter: null, sort: null, limit: 0, moreText: '' } : input.repeat === null ? null : check(RepeatSpecSchema, input.repeat, 'repeat'),
    gap: input.gap ?? 0,
    ...visibilityOf(input),
  };
  const set = new Set(input.rowIds);
  return {
    design: { ...design, groups: { ...(design.groups ?? {}), [id]: group }, rows: design.rows.map((r) => (set.has(r.id) ? { ...r, group: id } : r)) },
    id,
  };
}

function groupOf(design: EmailDesign, groupId: string): RowGroup {
  const g = design.groups?.[groupId];
  if (!g) throw new MailblocksError('not_found', `No group with id "${groupId}".`);
  return g;
}

export function updateGroup(design: EmailDesign, input: { groupId: string; name?: string; repeat?: RepeatSpec | null; gap?: number } & Visibility): Result {
  const g = groupOf(design, input.groupId);
  const next: RowGroup = { ...g, ...visibilityOf(input) };
  if (input.name !== undefined) next.name = input.name;
  if (input.gap !== undefined) next.gap = input.gap;
  if (input.repeat !== undefined) next.repeat = input.repeat === null ? null : check(RepeatSpecSchema, input.repeat, 'repeat');
  return { design: { ...design, groups: { ...design.groups, [g.id]: next } } };
}

/** Dissolve a group; its rows stay as plain rows. */
export function ungroup(design: EmailDesign, input: { groupId: string }): Result {
  groupOf(design, input.groupId);
  const groups = { ...design.groups };
  delete groups[input.groupId];
  return { design: { ...design, groups, rows: design.rows.map((r) => (r.group === input.groupId ? { ...r, group: null } : r)) } };
}

/** Delete a group and all its rows. */
export function removeGroup(design: EmailDesign, input: { groupId: string }): Result {
  groupOf(design, input.groupId);
  const groups = { ...design.groups };
  delete groups[input.groupId];
  return { design: { ...design, groups, rows: design.rows.filter((r) => r.group !== input.groupId) } };
}

/** Add a row to a group or take it out (groupId null). The row must sit next to the group. */
export function setRowGroup(design: EmailDesign, input: { rowId: string; groupId: string | null }): Result {
  const i = rowIndex(design, input.rowId);
  if (input.groupId) {
    groupOf(design, input.groupId);
    const near = design.rows[i - 1]?.group === input.groupId || design.rows[i + 1]?.group === input.groupId;
    if (!near) throw new MailblocksError('not_allowed', 'The row must be directly above or below the group. Move it there first.');
  } else if (design.rows[i].group) {
    // Taking a middle row out would split the group.
    const g = design.rows[i].group;
    if (design.rows[i - 1]?.group === g && design.rows[i + 1]?.group === g)
      throw new MailblocksError('not_allowed', 'Only the first or last row of a group can leave it. Move the row out instead.');
  }
  const rows = [...design.rows];
  rows[i] = { ...rows[i], group: input.groupId };
  return { design: dropEmptyGroups({ ...design, rows }) };
}

// ---------------------------------------------------------------- reading

export interface OutlineBlock {
  id: string;
  type: string;
  summary: string;
  locked?: boolean;
}
export interface OutlineRow {
  id: string;
  name?: string;
  group?: string | null;
  columns: { id: string; width: number; blocks: OutlineBlock[] }[];
  repeats?: string;
  conditional?: boolean;
  locked?: boolean;
}

const strip = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
function summarize(b: Block): string {
  const p = b.props as Record<string, any>;
  const s =
    b.type === 'text' || b.type === 'heading' ? strip(p.html) :
    b.type === 'image' ? p.alt || p.src :
    b.type === 'button' ? `${p.text} → ${p.href}` :
    b.type === 'field' ? p.path :
    b.type === 'repeater' ? `${p.layout} over ${p.source?.kind}${p.source?.field ? ':' + p.source.field : ''}, ${p.columns?.length ?? 0} columns` :
    b.type === 'timer' ? `ends ${p.endAt}` :
    b.type === 'custom' ? p.kind :
    b.type === 'spacer' ? `${p.height}px` : '';
  return String(s ?? '').slice(0, 80);
}

/** A compact tree of the design: ids, types and one-line summaries. Small enough to hand to an AI. */
export function getOutline(design: EmailDesign): { rows: OutlineRow[]; groups: Record<string, { name?: string; repeats?: string; rowIds: string[] }> } {
  const rows = design.rows.map((r) => {
    const o: OutlineRow = {
      id: r.id,
      columns: r.columns.map((c, i) => ({ id: c.id, width: r.cells[i], blocks: c.blocks.map((b) => ({ id: b.id, type: b.type, summary: summarize(b), ...(b.locked ? { locked: true } : {}) })) })),
    };
    if (r.name) o.name = r.name;
    if (r.group) o.group = r.group;
    if (r.repeat) o.repeats = r.repeat.source.kind;
    if (r.condition?.rules?.length) o.conditional = true;
    if (r.locked) o.locked = true;
    return o;
  });
  const groups: Record<string, { name?: string; repeats?: string; rowIds: string[] }> = {};
  for (const run of rowRuns(design)) {
    if (!run.group) continue;
    const g = design.groups?.[run.group];
    groups[run.group] = { name: g?.name, repeats: g?.repeat?.source.kind, rowIds: run.rows.map((r) => r.id) };
  }
  return { rows, groups };
}

/** Every block, optionally of one type, with where it sits. */
export function listBlocks(design: EmailDesign, input: { type?: BlockType } = {}): (Block & { rowId: string; columnId: string })[] {
  return design.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks.filter((b) => !input.type || b.type === input.type).map((b) => ({ ...b, rowId: r.id, columnId: c.id }))));
}

/** Defaults for a block type: what you get if you pass no props. */
export function blockDefaults(input: { type: BlockType }): Record<string, unknown> {
  if (!(input.type in BlockPropsSchemas)) throw new MailblocksError('invalid_input', `Unknown block type "${input.type}".`);
  return defaultProps(input.type) as unknown as Record<string, unknown>;
}
