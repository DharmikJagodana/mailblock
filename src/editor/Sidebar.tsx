import React, { useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { ROW_LAYOUTS } from '../schema/defaults';
import type { BlockType } from '../schema/types';
import { useEditor } from './context';
import { Layers } from './Layers';
import { ComponentLibrary } from './ComponentLibrary';
import { BLOCK_META } from './meta';
import { useConfig, useIcon, useT, type SidebarTab } from './config';

export interface SidebarProps {
  onAddBlock: (type: BlockType | `custom:${string}`) => void;
  onAddRow: (cells: number[]) => void;
  onAddSaved: (id: string) => void;
  onAddGroup: () => void;
}

export function Sidebar({ onAddBlock, onAddRow, onAddSaved, onAddGroup }: SidebarProps) {
  const config = useConfig();
  const t = useT();
  const icon = useIcon();
  const tabs: SidebarTab[] = (config.sidebar && config.sidebar.tabs) || ['blocks', 'rows', 'layers'];
  const [tabState, setTab] = useState<SidebarTab>((config.sidebar && config.sidebar.defaultTab) || tabs[0] || 'blocks');
  const tab = tabs.includes(tabState) ? tabState : tabs[0];
  const { savedRows, schema, customBlocks } = useEditor();
  const customs = Object.values(customBlocks);
  // Palette entries in config order (or the default order), with their group.
  type Entry = { key: string; id: string; icon: React.ReactNode; label: string; group: 'content' | 'data'; add: () => void };
  const builtIn = (t2: BlockType): Entry => ({ key: t2, id: `palette-block:${t2}`, icon: icon(t2), label: t(BLOCK_META[t2].label), group: BLOCK_META[t2].group, add: () => onAddBlock(t2) });
  const custom = (c: (typeof customs)[number]): Entry => ({ key: `custom:${c.kind}`, id: `palette-block:custom:${c.kind}`, icon: c.icon ?? icon('custom'), label: t(c.label), group: c.group === 'data' ? 'data' : 'content', add: () => onAddBlock(`custom:${c.kind}`) });
  const entries: Entry[] = config.blocks
    ? config.blocks.flatMap((k) => {
        if (k.startsWith('custom:')) {
          const c = customBlocks[k.slice(7)];
          return c ? [custom(c)] : [];
        }
        return k in BLOCK_META && k !== 'custom' ? [builtIn(k as BlockType)] : [];
      })
    : [...(Object.keys(BLOCK_META) as BlockType[]).filter((k) => k !== 'custom').map(builtIn), ...customs.map(custom)];
  const content = entries.filter((e) => e.group === 'content');
  const data = entries.filter((e) => e.group === 'data');
  const TAB_LABEL: Record<SidebarTab, string> = { blocks: 'Blocks', rows: 'Rows', layers: 'Layers' };
  return (
    <aside className="mb-sidebar">
      {config.slots?.sidebarTop}
      {tabs.length > 1 && (
        <div className="mb-tabs" role="tablist">
          {tabs.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'is-active' : ''} onClick={() => setTab(k)}>
              {t(TAB_LABEL[k])}
            </button>
          ))}
        </div>
      )}
      {tab === 'layers' ? (
        <Layers />
      ) : tab === 'blocks' ? (
        <div className="mb-palette">
          {content.length > 0 && (
            <>
              <div className="mb-palette-title">{t('Content')}</div>
              <div className="mb-palette-grid">
                {content.map((e) => (
                  <PaletteItem key={e.key} id={e.id} icon={e.icon} label={e.label} onClick={e.add} />
                ))}
              </div>
            </>
          )}
          {data.length > 0 && (
            <>
              <div className="mb-palette-title">{t('Data')}{schema?.name ? ` · ${schema.name}` : ''}</div>
              <div className="mb-palette-grid">
                {data.map((e) => (
                  <PaletteItem key={e.key} id={e.id} icon={e.icon} label={e.label} onClick={e.add} wide />
                ))}
              </div>
            </>
          )}
          <p className="mb-hint">{t('Drag onto the email, or click to add below the selection.')}</p>
        </div>
      ) : (
        <div className="mb-palette">
          <ComponentLibrary />
          <div className="mb-palette-title">{t('Column layouts')}</div>
          <div className="mb-layouts">
            {ROW_LAYOUTS.map((cells) => (
              <PaletteItem
                key={cells.join('-')}
                id={`palette-row:${cells.join(',')}`}
                onClick={() => onAddRow(cells)}
                label={cells.length === 1 ? t('1 column') : t('{n} columns', { n: cells.length })}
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
          <div className="mb-palette-title">{t('Containers')}</div>
          <div className="mb-layouts">
            <PaletteItem id="palette-group" icon={icon('group')} label={t('Repeating group of rows')} onClick={onAddGroup} wide />
          </div>
          <p className="mb-hint">{t('Several rows that repeat together per item, e.g. three rows per product.')}</p>
          {savedRows.length > 0 && (
            <>
              <div className="mb-palette-title">{t('Saved rows')}</div>
              <div className="mb-layouts">
                {savedRows.map((s) => (
                  <PaletteItem key={s.id} id={`palette-saved-row:${s.id}`} icon={icon('saveRow')} label={s.name} onClick={() => onAddSaved(s.id)} wide />
                ))}
              </div>
            </>
          )}
        </div>
      )}
      {config.slots?.sidebarBottom}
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
