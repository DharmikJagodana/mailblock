import type { Block, Row } from "../types/design";
import React from 'react';
import { moveBlock, moveRow, rowRuns } from '../schema/ops';
import { useEditor } from './context';
import { useIcon, useT } from './config';
import { revealNode } from './focus';
import { BLOCK_META } from './meta';
import { BlockType, EditorIcon } from '../types/enums';

function blockName(b: Block, custom: (k: string) => string | undefined, t: (s: string) => string = (s) => s): string {
  const base = t(b.type === BlockType.Custom ? custom(b.props.kind) ?? 'Custom' : BLOCK_META[b.type]?.label ?? b.type);
  const p = b.props as any;
  const text =
    b.type === BlockType.Text || b.type === BlockType.Heading ? String(p.html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() :
    b.type === BlockType.Button ? p.text :
    b.type === BlockType.Field ? p.path :
    b.type === BlockType.Image ? p.alt :
    '';
  return text ? `${base}: ${text.slice(0, 28)}${text.length > 28 ? '…' : ''}` : base;
}

/** Tree of rows, columns and blocks; click to select, arrows to reorder. */
export function Layers() {
  const t = useT();
  const icon = useIcon();
  const { design, selection, select, update, customBlocks, isLocked, readOnly } = useEditor();
  const sel = (kind: string, id: string) => selection.kind === kind && 'id' in selection && selection.id === id;
  const rowItem = (row: Row, index: number) => (
    <li key={row.id}>
      <div className={`mb-layer${sel('row', row.id) ? ' is-active' : ''}`}>
        <button type="button" className="mb-layer-name" onClick={(e) => { select({ kind: 'row', id: row.id }); revealNode(e.currentTarget, row.id); }}>
          {icon(EditorIcon.Row)} {row.name || t('Row {n}', { n: index + 1 })} <span className="mb-muted">({t('{n} col', { n: row.cells.length })})</span>
          {row.repeat && <span className="mb-layer-tag">{icon(EditorIcon.Repeat)} {t('repeats')}</span>}
          {row.condition?.rules?.length ? <span className="mb-layer-tag">{t('if')}</span> : null}
          {row.locked && ' 🔒'}
        </button>
        {!readOnly && !isLocked(row.id) && (
          <span className="mb-layer-actions">
            <button type="button" title={t('Move up')} aria-label={t('Move up')} disabled={index === 0} onClick={() => update((d) => moveRow(d, row.id, index - 1))}>{icon(EditorIcon.MoveUp)}</button>
            <button type="button" title={t('Move down')} aria-label={t('Move down')} disabled={index === design.rows.length - 1} onClick={() => update((d) => moveRow(d, row.id, index + 2))}>{icon(EditorIcon.MoveDown)}</button>
          </span>
        )}
      </div>
      <ul>
        {row.columns.map((c, ci) => (
          <li key={c.id}>
            {row.columns.length > 1 && (
              <div className={`mb-layer${sel('column', c.id) ? ' is-active' : ''}`}>
                <button type="button" className="mb-layer-name mb-muted" onClick={(e) => { select({ kind: 'column', id: c.id }); revealNode(e.currentTarget, c.id); }}>
                  {t('Column {n}', { n: ci + 1 })}
                </button>
              </div>
            )}
            <ul>
              {c.blocks.map((b, bi) => (
                <li key={b.id}>
                  <div className={`mb-layer${sel('block', b.id) ? ' is-active' : ''}`}>
                    <button type="button" className="mb-layer-name" onClick={(e) => { select({ kind: 'block', id: b.id }); revealNode(e.currentTarget, b.id); }}>
                      <span className="mb-layer-icon">{b.type === BlockType.Custom ? customBlocks[b.props.kind]?.icon ?? icon(BlockType.Custom) : icon(b.type)}</span>
                      {blockName(b, (k) => customBlocks[k]?.label, t)}
                      {b.condition?.rules?.length ? <span className="mb-layer-tag">{t('if')}</span> : null}
                      {b.locked && ' 🔒'}
                    </button>
                    {!readOnly && !isLocked(b.id) && (
                      <span className="mb-layer-actions">
                        <button type="button" title={t('Move up')} aria-label={t('Move up')} disabled={bi === 0} onClick={() => update((d) => moveBlock(d, b.id, c.id, bi - 1))}>{icon(EditorIcon.MoveUp)}</button>
                        <button type="button" title={t('Move down')} aria-label={t('Move down')} disabled={bi === c.blocks.length - 1} onClick={() => update((d) => moveBlock(d, b.id, c.id, bi + 2))}>{icon(EditorIcon.MoveDown)}</button>
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </li>
  );
  return (
    <div className="mb-layers">
      <ul>
        {rowRuns(design).map((run) => {
          if (!run.group) return rowItem(run.rows[0], run.start);
          const g = design.groups![run.group];
          return (
            <li key={run.group + run.start}>
              <div className={`mb-layer mb-layer-group${sel('group', g.id) ? ' is-active' : ''}`}>
                <button type="button" className="mb-layer-name" onClick={(e) => { select({ kind: 'group', id: g.id }); revealNode(e.currentTarget, g.id); }}>
                  {icon(EditorIcon.Repeat)} {g.name || t('Repeating group')}
                </button>
              </div>
              <ul>{run.rows.map((r, i) => rowItem(r, run.start + i))}</ul>
            </li>
          );
        })}
      </ul>
      {!design.rows.length && <p className="mb-hint">{t('No rows yet.')}</p>}
      <p className="mb-hint">{t('Shortcuts: Ctrl+C / Ctrl+X / Ctrl+V copy, cut and paste, Ctrl+D duplicates, Alt+↑ / Alt+↓ move, Delete removes, Ctrl+Z undo.')}</p>
    </div>
  );
}
