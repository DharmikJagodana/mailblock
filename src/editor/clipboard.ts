import type { Block, EmailDesign, Row } from "../types/design";
import type { Selection } from "../types/editor";
import { cloneWithNewIds, createRow } from '../schema/defaults';
import { endOfContent, findBlock, findColumn, findRow, insertBlock, insertRow } from '../schema/ops';
import { NodeKind } from '../types/enums';

/** `from` is where a cut took the block or row away, so a paste with nothing selected puts it back there. */
let memory: { kind: typeof NodeKind.Row; row: Row; from?: number } | { kind: typeof NodeKind.Block; block: Block; from?: { columnId: string; index: number } } | null = null;

export function copySelection(design: EmailDesign, sel: Selection, cut = false): boolean {
  if (sel.kind === NodeKind.Block) {
    const loc = findBlock(design, sel.id);
    if (!loc) return false;
    memory = { kind: 'block', block: loc.block, from: cut ? { columnId: loc.column.id, index: loc.blockIndex } : undefined };
  } else if (sel.kind === NodeKind.Row) {
    const r = findRow(design, sel.id);
    if (!r) return false;
    memory = { kind: 'row', row: { ...r.row, group: null }, from: cut ? r.index : undefined };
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
    return clip.kind === 'row' && clip.from !== undefined ? Math.min(clip.from, design.rows.length) : endOfContent(design);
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
  const from = clip.from && findColumn(design, clip.from.columnId);
  if (from) return { design: insertBlock(design, clip.from!.columnId, Math.min(clip.from!.index, from.column.blocks.length), block), selection: { kind: 'block', id: block.id } };
  return { design: insertRow(design, createRow([1], [[block]]), rowIndexAfter()), selection: { kind: 'block', id: block.id } };
}
