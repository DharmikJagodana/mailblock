import React from 'react';
import { useDndMonitor, useDraggable, useDroppable } from '@dnd-kit/core';
import { duplicateBlock, duplicateRow, moveBlock, moveRow, removeBlock, removeGroup, removeRow, rowRuns, RowRun, ungroup } from '../schema/ops';
import type { Block, Column, Row } from '../schema/types';
import { BlockView } from './BlockView';
import { EditorContext, useEditor, useWithin, WithinContext } from './context';
import { useAsync } from './hooks';
import { resolveDesign } from '../library/resolve';
import { applyTheme } from '../theme/apply';
import { sourceOptions, sourceKey } from './dataOptions';
import { BLOCK_META } from './meta';

export function Canvas() {
  const { design, select, device, selection } = useEditor();
  const b = design.body;
  const width = device === 'mobile' ? 375 : b.width;
  const [dragKind, setDragKind] = React.useState<'block' | 'row' | null>(null);
  useDndMonitor({
    onDragStart: (e) => setDragKind(/row|group/.test(String(e.active.id)) ? 'row' : 'block'),
    onDragEnd: () => setDragKind(null),
    onDragCancel: () => setDragKind(null),
  });
  return (
    <div
      className={`mb-canvas${dragKind ? ` is-dragging-${dragKind}` : ''}`}
      style={{ backgroundColor: b.backgroundColor }}
      onClick={() => select({ kind: 'body' })}
    >
      <div
        className={`mb-email${selection.kind === 'body' ? ' is-body-selected' : ''}${device === 'mobile' ? ' is-mobile' : ''}`}
        dir={b.direction}
        style={{ width, fontFamily: b.fontFamily, fontSize: b.fontSize, color: b.textColor, ['--mb-link' as any]: b.linkColor, ['--mb-link-deco' as any]: b.linkUnderline ? 'underline' : 'none' }}
      >
        <RowSlot index={0} />
        {rowRuns(design).map((run) =>
          run.group ? (
            <React.Fragment key={run.group + run.start}>
              <GroupView run={run} />
              <RowSlot index={run.start + run.rows.length} />
            </React.Fragment>
          ) : (
            <React.Fragment key={run.rows[0].id}>
              <RowView row={run.rows[0]} index={run.start} />
              <RowSlot index={run.start + 1} />
            </React.Fragment>
          )
        )}
        {!design.rows.length && <div className="mb-empty">Drag a block or a column layout here to start.</div>}
      </div>
    </div>
  );
}

function GroupView({ run }: { run: RowRun }) {
  const { design, selection, select, update, schema, readOnly } = useEditor();
  const group = design.groups![run.group!];
  const selected = selection.kind === 'group' && selection.id === group.id;
  const within = useWithin();
  const label = group.repeat ? sourceOptions(schema).find((o) => o.value === sourceKey(group.repeat!.source))?.label ?? 'items' : null;
  const inner = (
    <div
      className={`mb-group${selected ? ' is-selected' : ''}`}
      onClick={(e) => {
        stop(e);
        select({ kind: 'group', id: group.id });
      }}
    >
      <div className="mb-group-head">
        <span className="mb-group-label">
          ⟳ {group.name || 'Repeating group'}
          {label ? ` · repeats for each of ${label}` : ' · not repeating'}
          {group.condition?.rules?.length ? ' · conditional' : ''}
        </span>
        {!readOnly && selected && (
          <span className="mb-group-actions" onClick={stop}>
            <button type="button" title="Remove the container, keep the rows" onClick={() => (update((d) => ungroup(d, group.id)), select({ kind: 'body' }))}>Ungroup</button>
            <button type="button" title="Delete the group and its rows" className="mb-danger" onClick={() => (update((d) => removeGroup(d, group.id)), select({ kind: 'body' }))}>🗑</button>
          </span>
        )}
      </div>
      {run.rows.map((r, i) => (
        <React.Fragment key={r.id}>
          <RowView row={r} index={run.start + i} />
          {i < run.rows.length - 1 && <RowSlot index={run.start + i + 1} />}
        </React.Fragment>
      ))}
    </div>
  );
  return group.repeat ? <WithinContext.Provider value={[...within, group.repeat]}>{inner}</WithinContext.Provider> : inner;
}

function RowSlot({ index }: { index: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: `rowslot:${index}` });
  return <div ref={setNodeRef} className={`mb-row-slot${isOver ? ' is-over' : ''}`} />;
}

function BlockSlot({ columnId, index, fill, disabled }: { columnId: string; index: number; fill?: boolean; disabled?: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: `blockslot:${columnId}:${index}`, disabled });
  return <div ref={setNodeRef} className={`mb-block-slot${fill ? ' is-fill' : ''}${isOver ? ' is-over' : ''}`} />;
}

function stop(e: React.SyntheticEvent) {
  e.stopPropagation();
}

function RowView({ row, index }: { row: Row; index: number }) {
  return row.component ? <LinkedRowView row={row} index={index} /> : <PlainRowView row={row} index={index} />;
}

/** A linked central component: drawn from the library, edited only through its panel. */
function LinkedRowView({ row, index }: { row: Row; index: number }) {
  const outer = useEditor();
  const { design, selection, select, update, components, readOnly, isLocked } = outer;
  const ref = row.component!;
  const key = JSON.stringify(ref);
  const resolved = useAsync(components ? () => resolveDesign({ ...design, rows: [{ ...row, group: null }], groups: {} }, components) : null, [components, key, design.body]);
  const info = useAsync(components ? () => components.getComponent(ref.componentId) : null, [components, ref.componentId]);
  const locked = isLocked(row.id);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `row:${row.id}`, disabled: readOnly || locked });
  const selected = selection.kind === 'row' && selection.id === row.id;
  const inner = React.useMemo(
    () =>
      resolved.data
        ? { ...outer, design: outer.theme ? applyTheme(resolved.data.design, outer.theme).design : resolved.data.design, readOnly: true, selection: { kind: 'body' as const }, select: () => select({ kind: 'row', id: row.id }), update: () => {}, isLocked: () => true }
        : null,
    [resolved.data, outer, row.id, select]
  );
  const used = resolved.data?.used[0];
  const label = `${info.data?.name ?? ref.componentId} · ${used ? `v${used.version}` : String(ref.version)}${used && String(ref.version) !== String(used.version) ? ` (${ref.version})` : ''}`;
  return (
    <div
      ref={setNodeRef}
      data-node-id={row.id}
      className={`mb-row mb-linked${selected ? ' is-selected' : ''}${isDragging ? ' is-dragging' : ''}`}
      onClick={(e) => {
        stop(e);
        select({ kind: 'row', id: row.id });
      }}
    >
      <div className="mb-row-badges">
        <span className="mb-badge mb-badge-linked">⧉ {label}</span>
        {row.locked && <span className="mb-badge mb-badge-lock">🔒 Locked</span>}
      </div>
      {!readOnly && !locked && (
        <div className="mb-node-toolbar mb-row-toolbar" onClick={stop}>
          <button type="button" className="mb-drag" title="Drag" {...attributes} {...listeners}>⠿</button>
          <button type="button" title="Move up" disabled={index === 0} onClick={() => update((d) => moveRow(d, row.id, index - 1))}>↑</button>
          <button type="button" title="Move down" disabled={index === design.rows.length - 1} onClick={() => update((d) => moveRow(d, row.id, index + 2))}>↓</button>
          <button type="button" title="Remove from this template" className="mb-danger" onClick={() => (update((d) => removeRow(d, row.id)), select({ kind: 'body' }))}>🗑</button>
        </div>
      )}
      {!components ? (
        <div className="mb-placeholder">Linked component “{ref.componentId}”. Pass the components prop to show it.</div>
      ) : resolved.error ? (
        <div className="mb-placeholder mb-error">{resolved.error.message}</div>
      ) : !inner ? (
        <div className="mb-placeholder">Loading {ref.componentId}…</div>
      ) : (
        <EditorContext.Provider value={inner}>
          <div className="mb-linked-body">
            {rowRuns(inner.design).map((run) =>
              run.group ? <GroupView key={run.group + run.start} run={run} /> : <PlainRowView key={run.rows[0].id} row={run.rows[0]} index={run.start} />
            )}
          </div>
        </EditorContext.Provider>
      )}
    </div>
  );
}

function PlainRowView({ row, index }: { row: Row; index: number }) {
  const { design, selection, select, update, device, onSaveRow, readOnly: ro, isLocked, theme } = useEditor();
  const surfaceLink = row.surface ? theme?.surfaces[row.surface]?.link : undefined;
  const locked = isLocked(row.id);
  const readOnly = ro || locked;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `row:${row.id}`, disabled: readOnly });
  const selected = selection.kind === 'row' && selection.id === row.id;
  const p = row.props;
  const sum = row.cells.reduce((a, c) => a + c, 0) || 1;
  const stack = device === 'mobile' && p.stackOnMobile !== false;
  const hidden = row.hideOn === device;
  const within = useWithin();
  const body = (
    <div
      ref={setNodeRef}
      data-node-id={row.id}
      className={`mb-row${selected ? ' is-selected' : ''}${isDragging ? ' is-dragging' : ''}${hidden ? ' is-hidden-device' : ''}`}
      style={{ backgroundColor: p.backgroundColor || undefined, ...(surfaceLink ? { ['--mb-link' as any]: surfaceLink } : {}) }}
      onClick={(e) => {
        stop(e);
        select({ kind: 'row', id: row.id });
      }}
    >
      <div className="mb-row-badges">
        {row.repeat && <span className="mb-badge mb-badge-data">Repeats per item</span>}
        {row.condition?.rules?.length ? <span className="mb-badge">Conditional</span> : null}
        {row.hideOn && <span className="mb-badge">Hidden on {row.hideOn}</span>}
        {row.locked && <span className="mb-badge mb-badge-lock">🔒 Locked</span>}
      </div>
      {!readOnly && (
        <div className="mb-node-toolbar mb-row-toolbar" onClick={stop}>
          <button type="button" className="mb-drag" title="Drag row" {...attributes} {...listeners}>⠿</button>
          <button type="button" title="Move up" disabled={index === 0} onClick={() => update((d) => moveRow(d, row.id, index - 1))}>↑</button>
          <button type="button" title="Move down" disabled={index === design.rows.length - 1} onClick={() => update((d) => moveRow(d, row.id, index + 2))}>↓</button>
          <button
            type="button"
            title="Duplicate row"
            onClick={() =>
              update((d) => {
                const r = duplicateRow(d, row.id);
                if (r.newId) setTimeout(() => select({ kind: 'row', id: r.newId! }));
                return r.design;
              })
            }
          >
            ⧉
          </button>
          {onSaveRow && (
            <button type="button" title="Save row for reuse" onClick={() => onSaveRow({ id: row.id, name: row.name || `Row ${index + 1}`, row })}>
              ☆
            </button>
          )}
          <button
            type="button"
            title="Delete row"
            className="mb-danger"
            onClick={() => {
              update((d) => removeRow(d, row.id));
              select({ kind: 'body' });
            }}
          >
            🗑
          </button>
        </div>
      )}
      <div
        className="mb-row-inner"
        style={{
          backgroundColor: p.contentBackgroundColor || design.body.contentBackgroundColor || undefined,
          backgroundImage: p.backgroundImage ? `url("${p.backgroundImage}")` : undefined,
          backgroundSize: 'cover',
          padding: p.padding,
          borderRadius: p.borderRadius || undefined,
          flexDirection: stack ? 'column' : 'row',
        }}
      >
        {row.columns.map((c, i) => (
          <ColumnView key={c.id} column={c} widthPct={stack ? 100 : (row.cells[i] / sum) * 100} locked={locked} />
        ))}
      </div>
    </div>
  );
  return row.repeat ? <WithinContext.Provider value={[...within, row.repeat]}>{body}</WithinContext.Provider> : body;
}

function ColumnView({ column, widthPct, locked }: { column: Column; widthPct: number; locked: boolean }) {
  const { selection, select } = useEditor();
  const p = column.props;
  const selected = selection.kind === 'column' && selection.id === column.id;
  return (
    <div
      className={`mb-column${selected ? ' is-selected' : ''}`}
      style={{
        width: `${widthPct}%`,
        backgroundColor: p.backgroundColor || undefined,
        padding: p.padding,
        border: p.border && p.border.width ? `${p.border.width}px ${p.border.style} ${p.border.color}` : undefined,
        borderRadius: p.borderRadius || undefined,
        alignSelf: p.verticalAlign === 'middle' ? 'center' : p.verticalAlign === 'bottom' ? 'flex-end' : 'flex-start',
      }}
      onClick={(e) => {
        stop(e);
        select({ kind: 'column', id: column.id });
      }}
    >
      {column.blocks.length === 0 ? (
        <BlockSlot columnId={column.id} index={0} fill disabled={locked} />
      ) : (
        <>
          <BlockSlot columnId={column.id} index={0} disabled={locked} />
          {column.blocks.map((b, i) => (
            <React.Fragment key={b.id}>
              <BlockWrapper block={b} />
              <BlockSlot columnId={column.id} index={i + 1} disabled={locked} />
            </React.Fragment>
          ))}
        </>
      )}
    </div>
  );
}

function BlockWrapper({ block }: { block: Block }) {
  const { selection, select, update, device, readOnly: ro, design, isLocked, customBlocks } = useEditor();
  const locked = isLocked(block.id);
  const readOnly = ro || locked;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `block:${block.id}`, disabled: readOnly });
  const selected = selection.kind === 'block' && selection.id === block.id;
  const hidden = block.hideOn === device;
  const conditional = !!block.condition?.rules?.length;
  const move = (dir: -1 | 1) =>
    update((d) => {
      for (const r of d.rows)
        for (const c of r.columns) {
          const i = c.blocks.findIndex((x) => x.id === block.id);
          if (i >= 0) return moveBlock(d, block.id, c.id, dir === 1 ? i + 2 : Math.max(0, i - 1));
        }
      return d;
    });
  return (
    <div
      ref={setNodeRef}
      className={`mb-block${selected ? ' is-selected' : ''}${isDragging ? ' is-dragging' : ''}${hidden ? ' is-hidden-device' : ''}`}
      data-block-id={block.id}
      data-node-id={block.id}
      onClick={(e) => {
        stop(e);
        if (!selected) select({ kind: 'block', id: block.id });
      }}
    >
      {(conditional || block.hideOn || block.locked) && (
        <div className="mb-block-badges">
          {conditional && <span className="mb-badge">Conditional</span>}
          {block.hideOn && <span className="mb-badge">Hidden on {block.hideOn}</span>}
          {block.locked && <span className="mb-badge mb-badge-lock">🔒</span>}
        </div>
      )}
      {selected && locked && (
        <div className="mb-node-toolbar mb-block-toolbar" onClick={stop}>
          <span className="mb-node-label">🔒 Locked</span>
        </div>
      )}
      {selected && !readOnly && (
        <div className="mb-node-toolbar mb-block-toolbar" onClick={stop}>
          <span className="mb-node-label">{block.type === 'custom' ? customBlocks[block.props.kind]?.label ?? 'Custom' : BLOCK_META[block.type]?.label ?? block.type}</span>
          <button type="button" className="mb-drag" title="Drag block" {...attributes} {...listeners}>⠿</button>
          <button type="button" title="Move up" onClick={() => move(-1)}>↑</button>
          <button type="button" title="Move down" onClick={() => move(1)}>↓</button>
          <button
            type="button"
            title="Duplicate"
            onClick={() =>
              update((d) => {
                const r = duplicateBlock(d, block.id);
                if (r.newId) setTimeout(() => select({ kind: 'block', id: r.newId! }));
                return r.design;
              })
            }
          >
            ⧉
          </button>
          <button
            type="button"
            title="Delete"
            className="mb-danger"
            onClick={() => {
              update((d) => removeBlock(d, block.id));
              select({ kind: 'body' });
            }}
          >
            🗑
          </button>
        </div>
      )}
      {!selected && !readOnly && (
        <button type="button" className="mb-hover-drag" title="Drag block" {...attributes} {...listeners} onClick={stop}>
          ⠿
        </button>
      )}
      <BlockView block={block} selected={selected && !locked} key={design.body.fontFamily} />
    </div>
  );
}
