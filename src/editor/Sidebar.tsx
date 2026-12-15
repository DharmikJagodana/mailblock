import React, { useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { ROW_LAYOUTS } from '../schema/defaults';
import type { BlockType } from '../schema/types';
import { useEditor } from './context';
import { Layers } from './Layers';
import { ComponentLibrary } from './ComponentLibrary';
import { BLOCK_META } from './meta';

export interface SidebarProps {
  onAddBlock: (type: BlockType | `custom:${string}`) => void;
  onAddRow: (cells: number[]) => void;
  onAddSaved: (id: string) => void;
  onAddGroup: () => void;
}

export function Sidebar({ onAddBlock, onAddRow, onAddSaved, onAddGroup }: SidebarProps) {
  const [tab, setTab] = useState<'blocks' | 'rows' | 'layers'>('blocks');
  const { savedRows, schema, customBlocks } = useEditor();
  const types = (Object.keys(BLOCK_META) as BlockType[]).filter((t) => t !== 'custom');
  const customs = Object.values(customBlocks);
  return (
    <aside className="mb-sidebar">
      <div className="mb-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'blocks'} className={tab === 'blocks' ? 'is-active' : ''} onClick={() => setTab('blocks')}>
          Blocks
        </button>
        <button type="button" role="tab" aria-selected={tab === 'rows'} className={tab === 'rows' ? 'is-active' : ''} onClick={() => setTab('rows')}>
          Rows
        </button>
        <button type="button" role="tab" aria-selected={tab === 'layers'} className={tab === 'layers' ? 'is-active' : ''} onClick={() => setTab('layers')}>
          Layers
        </button>
      </div>
      {tab === 'layers' ? (
        <Layers />
      ) : tab === 'blocks' ? (
        <div className="mb-palette">
          <div className="mb-palette-title">Content</div>
          <div className="mb-palette-grid">
            {types.filter((t) => BLOCK_META[t].group === 'content').map((t) => (
              <PaletteItem key={t} id={`palette-block:${t}`} icon={BLOCK_META[t].icon} label={BLOCK_META[t].label} onClick={() => onAddBlock(t)} />
            ))}
            {customs.filter((c) => c.group !== 'data').map((c) => (
              <PaletteItem key={c.kind} id={`palette-block:custom:${c.kind}`} icon={c.icon ?? '✦'} label={c.label} onClick={() => onAddBlock(`custom:${c.kind}`)} />
            ))}
          </div>
          <div className="mb-palette-title">Data{schema?.name ? ` · ${schema.name}` : ''}</div>
          <div className="mb-palette-grid">
            {types.filter((t) => BLOCK_META[t].group === 'data').map((t) => (
              <PaletteItem key={t} id={`palette-block:${t}`} icon={BLOCK_META[t].icon} label={BLOCK_META[t].label} onClick={() => onAddBlock(t)} wide />
            ))}
            {customs.filter((c) => c.group === 'data').map((c) => (
              <PaletteItem key={c.kind} id={`palette-block:custom:${c.kind}`} icon={c.icon ?? '✦'} label={c.label} onClick={() => onAddBlock(`custom:${c.kind}`)} wide />
            ))}
          </div>
          <p className="mb-hint">Drag onto the email, or click to add below the selection.</p>
        </div>
      ) : (
        <div className="mb-palette">
          <ComponentLibrary />
          <div className="mb-palette-title">Column layouts</div>
          <div className="mb-layouts">
            {ROW_LAYOUTS.map((cells) => (
              <PaletteItem
                key={cells.join('-')}
                id={`palette-row:${cells.join(',')}`}
                onClick={() => onAddRow(cells)}
                label={cells.length === 1 ? '1 column' : `${cells.length} columns`}
                icon={
                  <span className="mb-layout-preview">
                    {cells.map((c, i) => (
                      <span key={i} style={{ flex: c }} />
                    ))}
                  </span>
                }
                wide
              />
            ))}
          </div>
          <div className="mb-palette-title">Containers</div>
          <div className="mb-layouts">
            <PaletteItem id="palette-group" icon="⟳" label="Repeating group of rows" onClick={onAddGroup} wide />
          </div>
          <p className="mb-hint">Several rows that repeat together per item, e.g. three rows per product.</p>
          {savedRows.length > 0 && (
            <>
              <div className="mb-palette-title">Saved rows</div>
              <div className="mb-layouts">
                {savedRows.map((s) => (
                  <PaletteItem key={s.id} id={`palette-saved-row:${s.id}`} icon="☆" label={s.name} onClick={() => onAddSaved(s.id)} wide />
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
}

function PaletteItem({ id, icon, label, onClick, wide }: { id: string; icon: React.ReactNode; label: string; onClick: () => void; wide?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });
  return (
    <button ref={setNodeRef} type="button" className={`mb-palette-item${wide ? ' is-wide' : ''}${isDragging ? ' is-dragging' : ''}`} onClick={onClick} {...attributes} {...listeners}>
      <span className="mb-palette-icon">{icon}</span>
      <span>{label}</span>
    </button>
  );
}
