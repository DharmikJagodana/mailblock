import type { Block, Column, Row, RowRun } from "../types/design";
import { IssueMarker } from './IssueMarker';
import React from 'react';
import { useDndMonitor, useDraggable, useDroppable } from '@dnd-kit/core';
import { duplicateBlock, duplicateRow, insertRow, moveBlock, moveRow, removeBlock, removeGroup, removeRow, rowRuns, ungroup } from '../schema/ops';
import { BlockView } from './BlockView';
import { StarterScreen } from './Starter';
import { atBaseSize } from '../schema/baseSize';
import { createRow } from '../schema/defaults';
import { EditorContext, useEditor, useWithin, WithinContext } from './context';
import { useConfig, useIcon, useT } from './config';
import { useAsync } from './hooks';
import { resolveDesign } from '../library/resolve';
import { applyTheme } from '../theme/apply';
import { sourceOptions, sourceKey } from './dataOptions';
import { BLOCK_META } from './meta';
import { canvasBlocks, focusIntent } from './focus';
import { BlockType, Device, EditorIcon, NodeKind, VAlign } from '../types/enums';

export function Canvas() {
  const config = useConfig();
  const t = useT();
  const { design, select, device, selection, canvasWidth, update } = useEditor();
  const b = design.body;
  const width = canvasWidth;
  const [dragKind, setDragKind] = React.useState<typeof NodeKind.Block | typeof NodeKind.Row | null>(null);
  useDndMonitor({
    onDragStart: (e) => setDragKind(/row|group/.test(String(e.active.id)) ? 'row' : 'block'),
    onDragEnd: () => setDragKind(null),
    onDragCancel: () => setDragKind(null),
  });
  const canvasRef = React.useRef<HTMLDivElement>(null);
  // Links and controls inside the email are content, not editor controls: keep them out of the Tab order.
  React.useEffect(() => {
    canvasRef.current?.querySelectorAll<HTMLElement>('.mb-email a[href], .mb-email input, .mb-email iframe').forEach((el) => {
      if (!el.closest('.mb-node-toolbar, .mb-rt-toolbar, .mb-tags-menu')) el.tabIndex = -1;
    });
  });
  return (
    <div
      ref={canvasRef}
      className={`mb-canvas${dragKind ? ` is-dragging-${dragKind}` : ''}`}
      style={{ backgroundColor: b.backgroundColor }}
      onClick={() => select({ kind: 'body' })}
    >
      <div
        role="region"
        aria-label={t('Email canvas')}
        className={`mb-email${selection.kind === NodeKind.Body ? ' is-body-selected' : ''}${device === Device.Mobile ? ' is-mobile' : ''}`}
        dir={b.direction}
        style={{ width, fontFamily: b.fontFamily, fontSize: b.fontSize, color: b.textColor, ['--mb-link' as any]: b.linkColor, ['--mb-link-deco' as any]: b.linkUnderline ? 'underline' : 'none' }}
      >
        {design.rows.length > 0 && <RowSlot index={0} />}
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
        {!design.rows.length && (
          <EmptyDrop>{config.slots?.emptyCanvas ?? (
          <StarterScreen
            onStart={(rows) => {
              update((d) => ({ ...d, rows: rows.map((r) => ({ ...r, columns: r.columns.map((c) => ({ ...c, blocks: c.blocks.map((x) => atBaseSize(x, d.body.fontSize)) })) })) }));
              const first = rows[0]?.columns[0]?.blocks[0];
              if (first) select({ kind: 'block', id: first.id });
            }}
            onBlank={() => {
              // Nothing is selected, so the list of blocks stays open; the first one goes into this row.
              update((d) => insertRow(d, createRow([1]), 0));
            }}
          />
        )}</EmptyDrop>
        )}
      </div>
    </div>
  );
}

function GroupView({ run }: { run: RowRun }) {
  const t = useT();
  const icon = useIcon();
  const { design, selection, select, update, schema, readOnly } = useEditor();
  const group = design.groups![run.group!];
  const selected = selection.kind === NodeKind.Group && selection.id === group.id;
  const within = useWithin();
  const label = group.repeat ? sourceOptions(schema, t).find((o) => o.value === sourceKey(group.repeat!.source))?.label ?? t('items') : null;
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
          {icon(EditorIcon.Repeat)} {group.name || t('Repeating group')}
          {label ? ` · ${t('Repeats for each of {label}', { label })}` : ` · ${t('not repeating')}`}
          {group.condition?.rules?.length ? ` · ${t('conditional')}` : ''}
        </span>
        {!readOnly && selected && (
          <span className="mb-group-actions" onClick={stop}>
            <button type="button" title={t('Remove the container, keep the rows')} onClick={() => (update((d) => ungroup(d, group.id)), select({ kind: 'body' }))}>{t('Ungroup')}</button>
            <button type="button" title={t('Delete the group and its rows')} aria-label={t('Delete the group and its rows')} className="mb-danger" onClick={() => (update((d) => removeGroup(d, group.id)), select({ kind: 'body' }))}>{icon(EditorIcon.Delete)}</button>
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

/** The empty email: the whole starter area takes drops, as its text says. */
function EmptyDrop({ children }: { children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'rowslot:0' });
  return (
    <div ref={setNodeRef} className={`mb-empty-drop${isOver ? ' is-over' : ''}`}>
      {children}
    </div>
  );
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
  const t = useT();
  const icon = useIcon();
  const outer = useEditor();
  const { design, selection, select, update, components, readOnly, isLocked } = outer;
  const ref = row.component!;
  const key = JSON.stringify(ref);
  const resolved = useAsync(components ? () => resolveDesign({ ...design, rows: [{ ...row, group: null }], groups: {} }, components) : null, [components, key, design.body]);
  const info = useAsync(components ? () => components.getComponent(ref.componentId) : null, [components, ref.componentId]);
  const locked = isLocked(row.id);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `row:${row.id}`, disabled: readOnly || locked });
  const selected = selection.kind === NodeKind.Row && selection.id === row.id;
  const inner = React.useMemo(
    () =>
      resolved.data
        ? { ...outer, linked: true, design: outer.theme ? applyTheme(resolved.data.design, outer.theme).design : resolved.data.design, readOnly: true, selection: { kind: 'body' as const }, select: () => select({ kind: 'row', id: row.id }), update: () => {}, isLocked: () => true }
        : null,
    [resolved.data, outer, row.id, select]
  );
  const used = resolved.data?.used[0];
  const refName = ref.version === 'latest' ? t('Latest') : String(ref.version);
  const label = `${info.data?.name ?? ref.componentId} · ${used ? `v${used.version}` : refName}${used && String(ref.version) !== String(used.version) ? ` (${refName})` : ''}`;
  return (
    <div
      ref={setNodeRef}
      data-node-id={row.id}
      className={`mb-row mb-linked${selected ? ' is-selected' : ''}${isDragging ? ' is-dragging' : ''}`}
      tabIndex={0}
      role="group"
      aria-roledescription={t('linked component')}
      aria-label={label}
      onFocus={(e) => e.target === e.currentTarget && !selected && select({ kind: 'row', id: row.id })}
      onClick={(e) => {
        stop(e);
        select({ kind: 'row', id: row.id });
      }}
    >
      <div className="mb-row-badges">
        <span className="mb-badge mb-badge-linked">{icon(EditorIcon.Linked)} {label}</span>
        {row.locked && <span className="mb-badge mb-badge-lock">{icon(EditorIcon.Lock)} {t('Locked')}</span>}
      </div>
      {!readOnly && !locked && (
        <div className="mb-node-toolbar mb-row-toolbar" onClick={stop}>
          <button type="button" className="mb-drag" title={t('Drag')} aria-label={t('Drag')} {...attributes} {...listeners}>{icon(EditorIcon.Drag)}</button>
          <button type="button" title={t('Move up')} aria-label={t('Move up')} disabled={index === 0} onClick={() => update((d) => moveRow(d, row.id, index - 1))}>{icon(EditorIcon.MoveUp)}</button>
          <button type="button" title={t('Move down')} aria-label={t('Move down')} disabled={index === design.rows.length - 1} onClick={() => update((d) => moveRow(d, row.id, index + 2))}>{icon(EditorIcon.MoveDown)}</button>
          <button type="button" title={t('Remove from this template')} aria-label={t('Remove from this template')} className="mb-danger" onClick={() => (update((d) => removeRow(d, row.id)), select({ kind: 'body' }))}>{icon(EditorIcon.Delete)}</button>
        </div>
      )}
      {!components ? (
        <div className="mb-placeholder">{t('Linked component “{id}”. Pass the components prop to show it.', { id: ref.componentId })}</div>
      ) : resolved.error ? (
        <div className="mb-placeholder mb-error">{resolved.error.message}</div>
      ) : !inner ? (
        <div className="mb-placeholder">{t('Loading {name}…', { name: ref.componentId })}</div>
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
  const t = useT();
  const icon = useIcon();
  const { design, selection, select, update, device, onSaveRow, readOnly: ro, isLocked, theme, schema } = useEditor();
  const surfaceLink = row.surface ? theme?.surfaces[row.surface]?.link : undefined;
  const locked = isLocked(row.id);
  const readOnly = ro || locked;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `row:${row.id}`, disabled: readOnly });
  const selected = selection.kind === NodeKind.Row && selection.id === row.id;
  const p = row.props;
  const sum = row.cells.reduce((a, c) => a + c, 0) || 1;
  const stack = device === Device.Mobile && p.stackOnMobile !== false;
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
      <IssueMarker nodeId={row.id} kind="row" />
      <div className="mb-row-badges">
        {row.repeat && <span className="mb-badge mb-badge-data">{icon(EditorIcon.Repeat)} {t('Repeats for each of {label}', { label: sourceOptions(schema, t).find((o) => o.value === sourceKey(row.repeat!.source))?.label ?? t('items') })}</span>}
        {row.condition?.rules?.length ? <span className="mb-badge">{t('Conditional')}</span> : null}
        {row.hideOn && <span className="mb-badge">{row.hideOn === Device.Mobile ? t('Hidden on mobile') : t('Hidden on desktop')}</span>}
        {row.locked && <span className="mb-badge mb-badge-lock">{icon(EditorIcon.Lock)} {t('Locked')}</span>}
      </div>
      {!readOnly && (
        <div className="mb-node-toolbar mb-row-toolbar" onClick={stop}>
          <button type="button" className="mb-drag" title={t('Drag row')} aria-label={t('Drag row')} {...attributes} {...listeners}>{icon(EditorIcon.Drag)}</button>
          <button type="button" title={t('Move up')} aria-label={t('Move up')} disabled={index === 0} onClick={() => update((d) => moveRow(d, row.id, index - 1))}>{icon(EditorIcon.MoveUp)}</button>
          <button type="button" title={t('Move down')} aria-label={t('Move down')} disabled={index === design.rows.length - 1} onClick={() => update((d) => moveRow(d, row.id, index + 2))}>{icon(EditorIcon.MoveDown)}</button>
          <button
            type="button"
            title={t('Duplicate row')}
            onClick={() =>
              update((d) => {
                const r = duplicateRow(d, row.id);
                if (r.newId) setTimeout(() => select({ kind: 'row', id: r.newId! }));
                return r.design;
              })
            }
          >
            {icon(EditorIcon.Duplicate)}
          </button>
          {onSaveRow && (
            <button type="button" title={t('Save row for reuse')} onClick={() => onSaveRow({ id: row.id, name: row.name || `Row ${index + 1}`, row })}>
              {icon(EditorIcon.SaveRow)}
            </button>
          )}
          <button
            type="button"
            title={t('Delete row')}
            className="mb-danger"
            onClick={() => {
              update((d) => removeRow(d, row.id));
              select({ kind: 'body' });
            }}
          >
            {icon(EditorIcon.Delete)}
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
  const selected = selection.kind === NodeKind.Column && selection.id === column.id;
  return (
    <div
      className={`mb-column${selected ? ' is-selected' : ''}`}
      style={{
        width: `${widthPct}%`,
        backgroundColor: p.backgroundColor || undefined,
        padding: p.padding,
        border: p.border && p.border.width ? `${p.border.width}px ${p.border.style} ${p.border.color}` : undefined,
        borderRadius: p.borderRadius || undefined,
        alignSelf: p.verticalAlign === VAlign.Middle ? 'center' : p.verticalAlign === VAlign.Bottom ? 'flex-end' : 'flex-start',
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
  const t = useT();
  const icon = useIcon();
  const { selection, select, openSettings, openPicker, update, device, readOnly: ro, design, isLocked, customBlocks, linked } = useEditor();
  const locked = isLocked(block.id);
  const readOnly = ro || locked;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `block:${block.id}`, disabled: readOnly });
  const selected = selection.kind === NodeKind.Block && selection.id === block.id;
  // One tab stop for the whole canvas: the selected block, or the first block when none is.
  // The arrow keys move between blocks from there.
  const entry = React.useMemo(() => {
    if (selection.kind === NodeKind.Block) return null;
    for (const r of design.rows) if (!r.component) for (const c of r.columns) if (c.blocks[0]) return c.blocks[0].id;
    return null;
  }, [design.rows, selection.kind]);
  const tabStop = selected || entry === block.id;
  const hidden = block.hideOn === device;
  const conditional = !!block.condition?.rules?.length;
  const label = t(block.type === BlockType.Custom ? customBlocks[block.props.kind]?.label ?? 'Custom' : BLOCK_META[block.type]?.label ?? block.type);
  const pointer = React.useRef(false);
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const el = e.currentTarget;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!selected) {
        focusIntent.keyboard = true;
        select({ kind: 'block', id: block.id });
      }
      // Start editing: text goes into the canvas editor, everything else into the inspector.
      setTimeout(() => {
        const editable = el.querySelector<HTMLElement>('.mb-editable');
        if (editable) editable.focus();
        else el.closest('.mb-editor')?.querySelector<HTMLElement>('.mb-inspector-body input, .mb-inspector-body select, .mb-inspector-body textarea')?.focus();
      }, 40);
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey && !e.metaKey && !e.ctrlKey) {
      const all = canvasBlocks(e.currentTarget);
      const next = all[all.indexOf(e.currentTarget) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) {
        e.preventDefault();
        next.focus();
      }
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && !readOnly) {
      // Delete the focused block, then keep focus on the canvas at the next one.
      e.preventDefault();
      e.stopPropagation();
      const all = canvasBlocks(el);
      const i = all.indexOf(el);
      const id = (all[i + 1] ?? all[i - 1])?.dataset.blockId;
      const root = el.closest('.mb-email');
      update((d) => removeBlock(d, block.id));
      select({ kind: 'body' });
      if (id) setTimeout(() => {
        const next = root?.querySelector<HTMLElement>(`.mb-block[data-block-id="${id}"]`);
        if (next) {
          focusIntent.keyboard = true;
          next.focus();
        }
      }, 40);
    }
  };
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
      tabIndex={linked || !tabStop ? -1 : 0}
      role={linked ? undefined : 'group'}
      aria-roledescription={linked ? undefined : t('block')}
      aria-label={selected ? t('{label}, selected', { label }) : label}
      onPointerDown={() => (pointer.current = true)}
      onFocus={(e) => {
        if (e.target !== e.currentTarget) return;
        if (!pointer.current && !selected) {
          focusIntent.keyboard = true;
          select({ kind: 'block', id: block.id });
        }
        pointer.current = false;
      }}
      onKeyDown={onKeyDown}
      onClick={(e) => {
        stop(e);
        select({ kind: 'block', id: block.id });
      }}
    >
      <IssueMarker nodeId={block.id} kind="block" />
      {(conditional || block.hideOn || block.locked) && (
        <div className="mb-block-badges">
          {conditional && <span className="mb-badge">{t('Conditional')}</span>}
          {block.hideOn && <span className="mb-badge">{block.hideOn === Device.Mobile ? t('Hidden on mobile') : t('Hidden on desktop')}</span>}
          {block.locked && <span className="mb-badge mb-badge-lock">🔒</span>}
        </div>
      )}
      {selected && locked && (
        <div className="mb-node-toolbar mb-block-toolbar" onClick={stop}>
          <span className="mb-node-label">{icon(EditorIcon.Lock)} {t('Locked')}</span>
        </div>
      )}
      {selected && !readOnly && (
        <div className="mb-node-toolbar mb-block-toolbar" onClick={stop}>
          <span className="mb-node-label">{label}</span>
          {openPicker && <button type="button" className="mb-add-below" title={t('Add a block below')} aria-label={t('Add a block below')} onClick={openPicker}>{icon(EditorIcon.Plus)}</button>}
          {openSettings && <button type="button" className="mb-open-settings" title={t('Settings')} aria-label={t('Settings')} onClick={openSettings}>{icon(EditorIcon.Settings)}</button>}
          <button type="button" title={t('Select row')} aria-label={t('Select row')} onClick={() => { const r = design.rows.find((x) => x.columns.some((c) => c.blocks.some((bb) => bb.id === block.id))); if (r) select({ kind: 'row', id: r.id }); }}>{icon(EditorIcon.Group)}</button>
          <button type="button" title={t('Move up')} aria-label={t('Move up')} onClick={() => move(-1)}>{icon(EditorIcon.MoveUp)}</button>
          <button type="button" title={t('Move down')} aria-label={t('Move down')} onClick={() => move(1)}>{icon(EditorIcon.MoveDown)}</button>
          <button
            type="button"
            title={t('Duplicate')}
            onClick={() =>
              update((d) => {
                const r = duplicateBlock(d, block.id);
                if (r.newId) setTimeout(() => select({ kind: 'block', id: r.newId! }));
                return r.design;
              })
            }
          >
            {icon(EditorIcon.Duplicate)}
          </button>
          <button
            type="button"
            title={t('Delete')}
            className="mb-danger"
            onClick={() => {
              update((d) => removeBlock(d, block.id));
              select({ kind: 'body' });
            }}
          >
            {icon(EditorIcon.Delete)}
          </button>
        </div>
      )}
      {!readOnly && (
        <button type="button" className="mb-hover-drag" title={t('Drag block')} aria-label={t('Drag block')} {...attributes} {...listeners} onClick={stop}>
          {icon(EditorIcon.Move)}
        </button>
      )}
      <BlockView block={block} selected={selected && !locked} key={design.body.fontFamily} />
    </div>
  );
}
