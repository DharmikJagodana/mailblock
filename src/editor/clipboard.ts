/** Copy and paste of rows and blocks, kept in localStorage so it works across templates and tabs. */
import { cloneWithNewIds } from '../schema/defaults';
import { findBlock, findColumn, findRow, insertBlock, insertRow } from '../schema/ops';
import type { Block, EmailDesign, Row } from '../schema/types';
import type { Selection } from './context';

const KEY = 'mailblocks-clipboard';
let memory: { kind: 'row'; row: Row } | { kind: 'block'; block: Block } | null = null;

export function copySelection(design: EmailDesign, sel: Selection): boolean {
  if (sel.kind === 'block') {
    const loc = findBlock(design, sel.id);
    if (!loc) return false;
    memory = { kind: 'block', block: loc.block };
  } else if (sel.kind === 'row') {
    const r = findRow(design, sel.id);
    if (!r) return false;
    memory = { kind: 'row', row: { ...r.row, group: null } };
  } else return false;
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    /* storage may be unavailable */
  }
  return true;
}

function read(): typeof memory {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return memory;
}

/** Paste after the selection. Returns the new design and what to select, or null if there is nothing to paste. */
export function pasteClipboard(design: EmailDesign, sel: Selection): { design: EmailDesign; selection: Selection } | null {
  const clip = read();
  if (!clip) return null;
  const rowIndexAfter = () => {
    if (sel.kind === 'row') return (findRow(design, sel.id)?.index ?? design.rows.length - 1) + 1;
    if (sel.kind === 'block' || sel.kind === 'column') {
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
  if (sel.kind === 'block') {
    const loc = findBlock(design, sel.id);
    if (loc) return { design: insertBlock(design, loc.column.id, loc.blockIndex + 1, block), selection: { kind: 'block', id: block.id } };
  }
  if (sel.kind === 'column') {
    const c = findColumn(design, sel.id);
    if (c) return { design: insertBlock(design, sel.id, c.column.blocks.length, block), selection: { kind: 'block', id: block.id } };
  }
  if (sel.kind === 'row') {
    const r = findRow(design, sel.id);
    if (r) {
      const col = r.row.columns[0];
      return { design: insertBlock(design, col.id, col.blocks.length, block), selection: { kind: 'block', id: block.id } };
    }
  }
  return null;
}
