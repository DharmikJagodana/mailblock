/** Copy and paste of rows and blocks, kept in memory for this page only. Nothing is written to browser storage. */
import type { Block, EmailDesign, Row, Selection } from '../types';
import { cloneWithNewIds } from '../schema/defaults';
import { findBlock, findColumn, findRow, insertBlock, insertRow } from '../schema/ops';
import { NodeKind } from '../types/enums';

let memory: { kind: typeof NodeKind.Row; row: Row } | { kind: typeof NodeKind.Block; block: Block } | null = null;

export function copySelection(design: EmailDesign, sel: Selection): boolean {
  if (sel.kind === NodeKind.Block) {
    const loc = findBlock(design, sel.id);
    if (!loc) return false;
    memory = { kind: 'block', block: loc.block };
  } else if (sel.kind === NodeKind.Row) {
    const r = findRow(design, sel.id);
    if (!r) return false;
    memory = { kind: 'row', row: { ...r.row, group: null } };
  } else return false;
  return true;
}

/** Paste after the selection. Returns the new design and what to select, or null if there is nothing to paste. */
export function pasteClipboard(design: EmailDesign, sel: Selection): { design: EmailDesign; selection: Selection } | null {
  const clip = memory;
  if (!clip) return null;
  const rowIndexAfter = () => {
    if (sel.kind === NodeKind.Row) return (findRow(design, sel.id)?.index ?? design.rows.length - 1) + 1;
    if (sel.kind === NodeKind.Block || sel.kind === NodeKind.Column) {
      const row = sel.kind === 'block' ? findBlock(design, sel.id)?.row : findColumn(design, sel.id)?.row;
      if (row) return design.rows.indexOf(row) + 1;
    }
    return design.rows.length;
  };
  if (clip.kind === 'row') {
    const row = cloneWithNewIds(clip.row);
    return { design: insertRow(design, row, rowIndexAfter()), selection: { kind: 'row', id: row.id } };
  }
  const block = cloneWithNewIds(clip.block);
  if (sel.kind === NodeKind.Block) {
    const loc = findBlock(design, sel.id);
    if (loc) return { design: insertBlock(design, loc.column.id, loc.blockIndex + 1, block), selection: { kind: 'block', id: block.id } };
  }
  if (sel.kind === NodeKind.Column) {
    const c = findColumn(design, sel.id);
    if (c) return { design: insertBlock(design, sel.id, c.column.blocks.length, block), selection: { kind: 'block', id: block.id } };
  }
  if (sel.kind === NodeKind.Row) {
    const r = findRow(design, sel.id);
    if (r) {
      const col = r.row.columns[0];
      return { design: insertBlock(design, col.id, col.blocks.length, block), selection: { kind: 'block', id: block.id } };
    }
  }
  return null;
}
