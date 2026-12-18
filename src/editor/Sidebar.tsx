import type { SidebarProps, SidebarEntry } from '../types/internal';
import React, { useEffect, useRef, useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { ROW_LAYOUTS } from '../schema/defaults';
import { useEditor } from './context';
import { Layers } from './Layers';
import { ComponentLibrary } from './ComponentLibrary';
import { BLOCK_META } from './meta';
import { useConfig, useIcon, useT } from './config';
import { BlockGroup, BlockType, EditorIcon, SidebarTab } from '../types/enums';

export function Sidebar({ onAddBlock, onAddRow, onAddSaved, onAddGroup, searchTick = 0 }: SidebarProps) {
  const config = useConfig();
  const t = useT();
  const icon = useIcon();
  const tabs: SidebarTab[] = (config.sidebar && config.sidebar.tabs) || [SidebarTab.Blocks, SidebarTab.Rows, SidebarTab.Layers];
  const [tabState, setTab] = useState<SidebarTab>((config.sidebar && config.sidebar.defaultTab) || tabs[0] || SidebarTab.Blocks);
  const tab = tabs.includes(tabState) ? tabState : tabs[0];
  const { savedRows, schema, customBlocks } = useEditor();
  const customs = Object.values(customBlocks);
  // Palette entries in config order (or the default order), with their group.
  const builtIn = (t2: BlockType): SidebarEntry => ({ key: t2, id: `palette-block:${t2}`, icon: icon(t2), label: t(BLOCK_META[t2].label), group: BLOCK_META[t2].group, add: () => onAddBlock(t2) });
  const custom = (c: (typeof customs)[number]): SidebarEntry => ({ key: `custom:${c.kind}`, id: `palette-block:custom:${c.kind}`, icon: c.icon ?? icon(BlockType.Custom), label: t(c.label), group: c.group === BlockGroup.Data ? BlockGroup.Data : BlockGroup.Content, add: () => onAddBlock(`custom:${c.kind}`) });
  const entries: SidebarEntry[] = config.blocks
    ? config.blocks.flatMap((k) => {
        if (k.startsWith('custom:')) {
          const c = customBlocks[k.slice(7)];
          return c ? [custom(c)] : [];
        }
        return k in BLOCK_META && k !== BlockType.Custom ? [builtIn(k as BlockType)] : [];
      })
    : [...(Object.keys(BLOCK_META) as BlockType[]).filter((k) => k !== BlockType.Custom).map(builtIn), ...customs.map(custom)];
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!searchTick) return;
    if (tabs.includes(SidebarTab.Blocks)) setTab(SidebarTab.Blocks);
    const id = setTimeout(() => searchRef.current?.focus(), 60);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTick]);
  const q = query.trim().toLowerCase();
  const matches = (e: SidebarEntry) => !q || e.label.toLowerCase().includes(q) || (BLOCK_ALIASES[e.key] ?? '').includes(q) || e.key.toLowerCase().includes(q);
  const shown = entries.filter(matches);
  const content = shown.filter((e) => e.group === BlockGroup.Content);
  const data = shown.filter((e) => e.group === BlockGroup.Data);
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
      {tab === SidebarTab.Layers ? (
        <Layers />
      ) : tab === 'blocks' ? (
        <div className="mb-palette">
          <div className="mb-search" role="search">
            <input
              ref={searchRef}
              type="search"
              className="mb-input mb-palette-search"
              placeholder={t('Search blocks')}
              aria-label={t('Search blocks')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && shown[0]) (e.preventDefault(), shown[0].add(), setQuery(''));
                else if (e.key === 'Escape' && query) (e.stopPropagation(), setQuery(''));
              }}
            />
          </div>
          {q && !shown.length && <div className="mb-muted mb-center">{t('No blocks match "{q}".', { q: query.trim() })}</div>}
          {q && shown.length > 0 && <div className="mb-sr-only" role="status">{t(shown.length === 1 ? '1 block found. Press Enter to add it.' : '{n} blocks found. Press Enter to add the first.', { n: shown.length })}</div>}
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
            <PaletteItem id="palette-group" icon={icon(EditorIcon.Group)} label={t('Repeating group of rows')} onClick={onAddGroup} wide />
          </div>
          <p className="mb-hint">{t('Several rows that repeat together per item, e.g. three rows per product.')}</p>
          {savedRows.length > 0 && (
            <>
              <div className="mb-palette-title">{t('Saved rows')}</div>
              <div className="mb-layouts">
                {savedRows.map((s) => (
                  <PaletteItem key={s.id} id={`palette-saved-row:${s.id}`} icon={icon(EditorIcon.SaveRow)} label={s.name} onClick={() => onAddSaved(s.id)} wide />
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

/** Other words people search for, per block. */
const BLOCK_ALIASES: Record<string, string> = {
  heading: 'title headline h1 h2',
  text: 'paragraph copy body words rich',
  image: 'picture photo logo banner img',
  button: 'cta call to action link',
  divider: 'line separator rule hr',
  spacer: 'space gap empty padding',
  social: 'icons facebook instagram linkedin x twitter',
  menu: 'navigation nav links',
  video: 'youtube vimeo play',
  table: 'grid rows columns cells',
  html: 'code custom raw',
  field: 'merge tag value column data',
  repeater: 'list loop repeat subitems children line items',
  timer: 'countdown clock deadline',
};

function PaletteItem({ id, icon, label, onClick, wide }: { id: string; icon: React.ReactNode; label: string; onClick: () => void; wide?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`mb-palette-item${wide ? ' is-wide' : ''}${isDragging ? ' is-dragging' : ''}`}
      {...attributes}
      {...listeners}
      onClick={onClick}
      onKeyDown={(e) => {
        // Enter and Space add the block, as the hint says. Dragging stays on the pointer:
        // dnd-kit's keyboard drag would otherwise take these keys and add nothing.
        if ((e.key === 'Enter' || e.key === ' ') && !e.altKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          onClick();
          return;
        }
        listeners?.onKeyDown?.(e);
      }}
    >
      <span className="mb-palette-icon">{icon}</span>
      <span>{label}</span>
    </button>
  );
}
