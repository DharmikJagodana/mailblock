/**
 * Pure, immutable edit operations on a design. The editor's store and the
 * tests both use these, so every edit is easy to undo (keep the old object).
 */
import { cloneWithNewIds, createColumn, newId } from './defaults';
import { Block, BodyProps, Column, EmailDesign, RepeatSpec, Row, RowGroup } from './types';

export type NodeRef =
  | { kind: 'body' }
  | { kind: 'row'; rowId: string }
  | { kind: 'column'; rowId: string; columnId: string }
  | { kind: 'block'; blockId: string };

export interface BlockLocation {
  rowIndex: number;
  columnIndex: number;
  blockIndex: number;
  row: Row;
  column: Column;
  block: Block;
}

export function findBlock(design: EmailDesign, blockId: string): BlockLocation | null {
  for (let r = 0; r < design.rows.length; r++) {
    const row = design.rows[r];
    for (let c = 0; c < row.columns.length; c++) {
      const column = row.columns[c];
      const b = column.blocks.findIndex((x) => x.id === blockId);
      if (b >= 0) {
        return { rowIndex: r, columnIndex: c, blockIndex: b, row, column, block: column.blocks[b] };
      }
    }
  }
  return null;
}

export function findRow(design: EmailDesign, rowId: string): { row: Row; index: number } | null {
  const index = design.rows.findIndex((r) => r.id === rowId);
  return index < 0 ? null : { row: design.rows[index], index };
}

export function findColumn(
  design: EmailDesign,
  columnId: string
): { row: Row; column: Column; rowIndex: number; columnIndex: number } | null {
  for (let r = 0; r < design.rows.length; r++) {
    const c = design.rows[r].columns.findIndex((x) => x.id === columnId);
    if (c >= 0) return { row: design.rows[r], column: design.rows[r].columns[c], rowIndex: r, columnIndex: c };
  }
  return null;
}

function mapRows(design: EmailDesign, fn: (row: Row, i: number) => Row): EmailDesign {
  return { ...design, rows: design.rows.map(fn) };
}

function mapColumns(design: EmailDesign, fn: (col: Column, row: Row) => Column): EmailDesign {
  return mapRows(design, (row) => ({ ...row, columns: row.columns.map((c) => fn(c, row)) }));
}

export function updateBody(design: EmailDesign, patch: Partial<BodyProps>): EmailDesign {
  return { ...design, body: { ...design.body, ...patch } };
}

export function insertRow(design: EmailDesign, row: Row, index: number): EmailDesign {
  const rows = [...design.rows];
  const at = clamp(index, 0, rows.length);
  rows.splice(at, 0, row);
  return placeInGroup({ ...design, rows }, at);
}

export function moveRow(design: EmailDesign, rowId: string, toIndex: number): EmailDesign {
  const from = design.rows.findIndex((r) => r.id === rowId);
  if (from < 0) return design;
  const rows = [...design.rows];
  const [row] = rows.splice(from, 1);
  // toIndex is expressed in the original list; adjust after removal.
  const target = toIndex > from ? toIndex - 1 : toIndex;
  const at = clamp(target, 0, rows.length);
  rows.splice(at, 0, row);
  return fixGroupContiguity(placeInGroup({ ...design, rows }, at));
}

export function removeRow(design: EmailDesign, rowId: string): EmailDesign {
  return { ...design, rows: design.rows.filter((r) => r.id !== rowId) };
}

export function duplicateRow(design: EmailDesign, rowId: string): { design: EmailDesign; newId: string | null } {
  const found = findRow(design, rowId);
  if (!found) return { design, newId: null };
  const copy = cloneWithNewIds(found.row);
  return { design: insertRow(design, copy, found.index + 1), newId: copy.id };
}

export function updateRow(design: EmailDesign, rowId: string, patch: Partial<Row>): EmailDesign {
  return mapRows(design, (r) => (r.id === rowId ? { ...r, ...patch } : r));
}

/**
 * Change a row's column layout. Existing columns keep their blocks; extra
 * columns' blocks move into the last kept column so nothing is lost.
 */
export function setRowCells(design: EmailDesign, rowId: string, cells: number[]): EmailDesign {
  return mapRows(design, (row) => {
    if (row.id !== rowId) return row;
    const columns: Column[] = cells.map((_, i) => row.columns[i] ?? createColumn());
    const dropped = row.columns.slice(cells.length).flatMap((c) => c.blocks);
    if (dropped.length) {
      const last = columns[columns.length - 1];
      columns[columns.length - 1] = { ...last, blocks: [...last.blocks, ...dropped] };
    }
    return { ...row, cells: [...cells], columns };
  });
}

export function updateColumn(design: EmailDesign, columnId: string, patch: Partial<Column['props']>): EmailDesign {
  return mapColumns(design, (c) => (c.id === columnId ? { ...c, props: { ...c.props, ...patch } } : c));
}

export function insertBlock(design: EmailDesign, columnId: string, index: number, block: Block): EmailDesign {
  return mapColumns(design, (c) => {
    if (c.id !== columnId) return c;
    const blocks = [...c.blocks];
    blocks.splice(clamp(index, 0, blocks.length), 0, block);
    return { ...c, blocks };
  });
}

export function removeBlock(design: EmailDesign, blockId: string): EmailDesign {
  return mapColumns(design, (c) =>
    c.blocks.some((b) => b.id === blockId) ? { ...c, blocks: c.blocks.filter((b) => b.id !== blockId) } : c
  );
}

export function moveBlock(design: EmailDesign, blockId: string, toColumnId: string, toIndex: number): EmailDesign {
  const loc = findBlock(design, blockId);
  if (!loc) return design;
  let index = toIndex;
  if (loc.column.id === toColumnId && toIndex > loc.blockIndex) index -= 1;
  return insertBlock(removeBlock(design, blockId), toColumnId, index, loc.block);
}

export function duplicateBlock(design: EmailDesign, blockId: string): { design: EmailDesign; newId: string | null } {
  const loc = findBlock(design, blockId);
  if (!loc) return { design, newId: null };
  const copy = cloneWithNewIds(loc.block);
  return { design: insertBlock(design, loc.column.id, loc.blockIndex + 1, copy), newId: copy.id };
}

export function updateBlock(design: EmailDesign, blockId: string, patch: Partial<Block>): EmailDesign {
  return mapColumns(design, (c) =>
    c.blocks.some((b) => b.id === blockId)
      ? { ...c, blocks: c.blocks.map((b) => (b.id === blockId ? ({ ...b, ...patch } as Block) : b)) }
      : c
  );
}

export function updateBlockProps(design: EmailDesign, blockId: string, patch: Record<string, unknown>): EmailDesign {
  return mapColumns(design, (c) =>
    c.blocks.some((b) => b.id === blockId)
      ? {
          ...c,
          blocks: c.blocks.map((b) => (b.id === blockId ? ({ ...b, props: { ...b.props, ...patch } } as Block) : b)),
        }
      : c
  );
}

/** Every block in document order (used by validators and exports). */
export function allBlocks(design: EmailDesign): Block[] {
  return design.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks));
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

// ---------------------------------------------------------------------------
// Repeating groups

export interface RowRun {
  /** Group id, or null for a row outside any group. */
  group: string | null;
  rows: Row[];
  start: number;
}

/** Split the row list into runs: consecutive rows of one group, or single rows. */
export function rowRuns(design: EmailDesign): RowRun[] {
  const runs: RowRun[] = [];
  design.rows.forEach((r, i) => {
    const g = r.group && design.groups?.[r.group] ? r.group : null;
    const last = runs[runs.length - 1];
    if (g && last && last.group === g) last.rows.push(r);
    else runs.push({ group: g, rows: [r], start: i });
  });
  return runs;
}

/** Put the rows between the first and last given row (inclusive) into a new group. */
export function groupRows(design: EmailDesign, rowIds: string[], init: Partial<RowGroup> = {}): { design: EmailDesign; groupId: string | null } {
  const idx = rowIds.map((id) => design.rows.findIndex((r) => r.id === id)).filter((i) => i >= 0);
  if (!idx.length) return { design, groupId: null };
  const from = Math.min(...idx);
  const to = Math.max(...idx);
  const id = newId('g');
  const group: RowGroup = {
    id,
    name: init.name ?? 'Repeating group',
    repeat: init.repeat === undefined ? { source: { kind: 'children' }, filter: null, sort: null, limit: 0, moreText: '' } : init.repeat,
    gap: init.gap ?? 16,
    condition: init.condition ?? null,
    hideOn: init.hideOn ?? null,
  };
  return {
    groupId: id,
    design: {
      ...design,
      groups: { ...(design.groups ?? {}), [id]: group },
      rows: design.rows.map((r, i) => (i >= from && i <= to ? { ...r, group: id } : r)),
    },
  };
}

export function updateGroup(design: EmailDesign, groupId: string, patch: Partial<RowGroup>): EmailDesign {
  const g = design.groups?.[groupId];
  if (!g) return design;
  return { ...design, groups: { ...design.groups, [groupId]: { ...g, ...patch, id: groupId } } };
}

/** Remove the container; its rows stay in place as normal rows. */
export function ungroup(design: EmailDesign, groupId: string): EmailDesign {
  const groups = { ...(design.groups ?? {}) };
  delete groups[groupId];
  return { ...design, groups, rows: design.rows.map((r) => (r.group === groupId ? { ...r, group: null } : r)) };
}

/** Delete the group and all its rows. */
export function removeGroup(design: EmailDesign, groupId: string): EmailDesign {
  const groups = { ...(design.groups ?? {}) };
  delete groups[groupId];
  return { ...design, groups, rows: design.rows.filter((r) => r.group !== groupId) };
}

/** Add or remove one row from a group (only rows next to the group can join). */
export function setRowGroup(design: EmailDesign, rowId: string, groupId: string | null): EmailDesign {
  return mapRows(design, (r) => (r.id === rowId ? { ...r, group: groupId } : r));
}

/** After moves, a row keeps its group only if a neighbour shares it. */
export function fixGroupContiguity(design: EmailDesign): EmailDesign {
  let changed = false;
  const rows = design.rows.map((r, i) => {
    if (!r.group) return r;
    const prev = design.rows[i - 1];
    const next = design.rows[i + 1];
    const members = design.rows.filter((x) => x.group === r.group).length;
    if (members === 1 || prev?.group === r.group || next?.group === r.group) return r;
    changed = true;
    return { ...r, group: null };
  });
  return changed ? { ...design, rows } : design;
}

/** A row placed between two rows of the same group joins it; otherwise it keeps its group only next to it. */
function placeInGroup(design: EmailDesign, at: number): EmailDesign {
  const row = design.rows[at];
  const prev = design.rows[at - 1];
  const next = design.rows[at + 1];
  let group: string | null | undefined = row.group;
  if (prev?.group && prev.group === next?.group) group = prev.group;
  else if (row.group && prev?.group !== row.group && next?.group !== row.group && design.rows.some((r, i) => i !== at && r.group === row.group)) group = null;
  if (group === row.group) return design;
  const rows = [...design.rows];
  rows[at] = { ...row, group: group ?? null };
  return { ...design, rows };
}

/**
 * Where new content goes when nothing is selected: before the footer, not
 * under it. The footer is the run of rows at the end that are locked, linked
 * to a central component, or carry the unsubscribe link.
 */
export function endOfContent(design: EmailDesign): number {
  let i = design.rows.length;
  while (i > 0) {
    const r = design.rows[i - 1];
    if (r.locked || r.component || /unsubscribe/i.test(JSON.stringify(r.columns ?? r))) i--;
    else break;
  }
  return i === 0 ? design.rows.length : i;
}

/**
 * The selection one level up, for Esc: a block goes to its column when the
 * row has several, otherwise to its row; a column to its row; a row to its
 * repeating group if it has one; everything else to the email.
 */
export function parentOf(
  design: EmailDesign,
  sel: { kind: 'body' } | { kind: 'block' | 'column' | 'row' | 'group'; id: string },
): { kind: 'body' } | { kind: 'column' | 'row' | 'group'; id: string } {
  if (sel.kind === 'block') {
    const loc = findBlock(design, sel.id);
    if (!loc) return { kind: 'body' };
    return loc.row.columns.length > 1 ? { kind: 'column', id: loc.column.id } : { kind: 'row', id: loc.row.id };
  }
  if (sel.kind === 'column') {
    const c = findColumn(design, sel.id);
    return c ? { kind: 'row', id: c.row.id } : { kind: 'body' };
  }
  if (sel.kind === 'row') {
    const r = findRow(design, sel.id);
    return r?.row.group ? { kind: 'group', id: r.row.group } : { kind: 'body' };
  }
  return { kind: 'body' };
}

/** How a row repeats: not at all, on its own, or with the other rows of its group. */
export type RepeatMode = 'off' | 'row' | 'rows';

const NEW_REPEAT = (): RepeatSpec => ({ source: { kind: 'children' }, filter: null, sort: null, limit: 0, moreText: '' });

/** The row's repeat mode and the settings that drive it (the row's own, or its group's). */
export function repeatOf(design: EmailDesign, rowId: string): { mode: RepeatMode; spec: RepeatSpec | null; groupId: string | null } {
  const row = design.rows.find((r) => r.id === rowId);
  if (!row) return { mode: 'off', spec: null, groupId: null };
  const group = row.group ? design.groups?.[row.group] : null;
  if (row.repeat) return { mode: 'row', spec: row.repeat, groupId: row.group ?? null };
  if (group?.repeat) return { mode: 'rows', spec: group.repeat, groupId: group.id };
  return { mode: 'off', spec: null, groupId: row.group ?? null };
}

/**
 * Switch one row between "don't repeat", "repeat this row" and "repeat with
 * other rows" (a repeating group). The repeat settings carry over when the
 * mode changes, so the source, filter and sort are not lost.
 */
export function setRepeatMode(design: EmailDesign, rowId: string, mode: RepeatMode): { design: EmailDesign; groupId: string | null } {
  const cur = repeatOf(design, rowId);
  if (cur.mode === mode) return { design, groupId: cur.groupId };
  const spec = cur.spec ?? NEW_REPEAT();
  const members = cur.groupId ? design.rows.filter((r) => r.group === cur.groupId).length : 0;
  // A row in the middle of a group can't leave it without splitting the group.
  if (cur.mode === 'rows' && mode === 'row' && members > 1 && !canLeaveGroup(design, rowId)) return { design, groupId: cur.groupId };
  let d = design;
  // Leave the current mode.
  if (cur.mode === 'row') d = mapRows(d, (r) => (r.id === rowId ? { ...r, repeat: null } : r));
  if (cur.mode === 'rows' && cur.groupId) {
    if (members <= 1) d = ungroup(d, cur.groupId);
    else if (mode === 'off') d = updateGroup(d, cur.groupId, { repeat: null });
    else d = fixGroupContiguity(setRowGroup(d, rowId, null));
  }
  // Enter the new one.
  if (mode === 'row') return { design: mapRows(d, (r) => (r.id === rowId ? { ...r, repeat: spec } : r)), groupId: null };
  if (mode === 'rows') {
    const row = d.rows.find((r) => r.id === rowId);
    if (row?.group && d.groups?.[row.group]) return { design: updateGroup(d, row.group, { repeat: spec }), groupId: row.group };
    return groupRows(d, [rowId], { repeat: spec, name: 'Repeating rows' });
  }
  return { design: d, groupId: null };
}

/** A grouped row can leave its group only from the top or bottom edge. */
export function canLeaveGroup(design: EmailDesign, rowId: string): boolean {
  const i = design.rows.findIndex((r) => r.id === rowId);
  const g = design.rows[i]?.group;
  if (!g) return false;
  return design.rows[i - 1]?.group !== g || design.rows[i + 1]?.group !== g;
}
