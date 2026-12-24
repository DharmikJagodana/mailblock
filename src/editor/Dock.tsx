import type { DockProps, SectionStrip } from '../types/internal';
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SectionStripContext } from './context';
import { useIcon, useT } from './config';
import { EditorIcon, Orientation, SidebarTab } from '../types/enums';

const TAB_LABEL: Record<SidebarTab | 'body', string> = { blocks: 'Content', rows: 'Rows', layers: 'Layers', body: 'Body' };
const TAB_ICON: Record<SidebarTab | 'body', EditorIcon> = { blocks: EditorIcon.Blocks, rows: EditorIcon.Row, layers: EditorIcon.Group, body: EditorIcon.Settings };

/**
 * The editor's one side panel: a rail of tabs at the edge, and next to it what
 * the chosen tab holds. The settings of a selected block take the whole width,
 * rail included. The handle on its edge folds the panel away and leaves the rail.
 *
 * On small screens the rail lies along the bottom and the panel is a sheet above
 * it, holding the same content. With a block selected, the rail is a strip of its
 * settings: one tap opens the one that is needed, with the email still in view.
 */
export function Dock({ small, onDeselect, onAdd, tabs, tab, view, wide, open, onOpenChange, onEscape, hasHidden, onTab, children }: DockProps) {
  const t = useT();
  const icon = useIcon();
  const id = useId();
  const body = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const hasRail = tabs.length > 1 || small;
  const toggleLabel = open ? t('Hide panel') : t('Show panel');

  // What had focus can go away when the panel shows something else (a tile that was just
  // clicked, a closed panel's button): keep focus here instead of dropping it to the page.
  const focusInside = useRef(false);
  useEffect(() => {
    const track = (e: FocusEvent) => (focusInside.current = !!body.current?.contains(e.target as Node));
    document.addEventListener('focusin', track);
    return () => document.removeEventListener('focusin', track);
  }, []);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!focusInside.current) return;
    const frame = requestAnimationFrame(() => {
      const now = document.activeElement as HTMLElement | null;
      if (now && now !== document.body && now.getClientRects().length && getComputedStyle(now).visibility !== 'hidden') return;
      const closed = small ? rail.current?.querySelector<HTMLElement>('[role=tab][tabindex="0"]') : handle.current;
      (open ? body.current : closed)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [view, open, small]);

  // The sections of the settings in the sheet, in page order. The look comes after what the block says and does.
  const [sections, setSections] = useState<{ title: string; el: HTMLElement }[]>([]);
  const register = useCallback((title: string, el: HTMLElement) => {
    const entry = { title, el };
    setSections((s) => [...s, entry]);
    return () => setSections((s) => s.filter((x) => x !== entry));
  }, []);
  const [picked, setPicked] = useState<string | null>(null);
  const stripped = small && wide;
  const titles = useMemo(() => {
    const last = (title: string) => (title === 'Lock' ? 2 : title === 'Theme style' ? 1 : 0);
    return [...sections].sort((a, b) => last(a.title) - last(b.title) || (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)).map((x) => x.title);
  }, [sections]);
  const only = picked && titles.includes(picked) ? picked : (titles[0] ?? null);
  const strip = useMemo<SectionStrip | null>(() => (stripped ? { only, register } : null), [stripped, only, register]);
  useEffect(() => {
    if (stripped && open) rail.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [stripped, open, only]);

  const onRailKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const along = small ? (getComputedStyle(e.currentTarget).direction === 'rtl' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowRight', 'ArrowLeft']) : ['ArrowDown', 'ArrowUp'];
    const step = e.key === along[0] ? 1 : e.key === along[1] ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=tab]')];
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
  };

  return (
    <section
      className={`mb-dock${open ? '' : ' is-collapsed'}${wide ? ' is-wide' : ''}${small ? ' is-sheet' : ''}${hasRail ? '' : ' has-no-rail'}`}
      aria-label={t('Editor panel')}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open && onEscape()) e.stopPropagation();
      }}
    >
      <button ref={handle} type="button" className={`mb-dock-handle${!open && hasHidden ? ' has-dot' : ''}`} aria-expanded={open} aria-controls={id} title={toggleLabel} aria-label={toggleLabel} onClick={() => onOpenChange(!open)}>
        <span className="mb-dock-chevron">{icon(EditorIcon.Expand)}</span>
      </button>
      <div ref={body} id={id} className="mb-dock-body" tabIndex={-1}>
        <SectionStripContext.Provider value={strip}>{children}</SectionStripContext.Provider>
      </div>
      {stripped ? (
        <div className="mb-strip" ref={rail}>
          <button type="button" className="mb-strip-btn" title={t('Close')} aria-label={t('Close')} onClick={onDeselect}>{icon(EditorIcon.Close)}</button>
          {onAdd && (
            <button type="button" className="mb-strip-btn mb-strip-add" title={t('Add a block below')} aria-label={t('Add a block below')} onClick={onAdd}>{icon(EditorIcon.Plus)}</button>
          )}
          <div className="mb-strip-tabs" role="tablist" aria-label={t('Settings')} onKeyDown={onRailKey} onWheel={(e) => (e.currentTarget.scrollLeft += e.deltaY)}>
            {(titles.length ? titles : ['Settings']).map((title) => {
              const active = open && (title === only || !titles.length);
              return (
                <button key={title} type="button" role="tab" aria-selected={active} aria-controls={id} tabIndex={title === only || !titles.length ? 0 : -1} className={active ? 'is-active' : ''} onClick={() => { setPicked(title); onOpenChange(!active); }}>
                  {title === 'Lock' ? t('Lock') : t(title)}
                </button>
              );
            })}
          </div>
        </div>
      ) : hasRail && (
        <div className="mb-rail" role="tablist" ref={rail} aria-orientation={small ? Orientation.Horizontal : Orientation.Vertical} aria-label={t('Editor panel')} onKeyDown={onRailKey}>
          {tabs.map((k, i) => (
            <button key={k} type="button" role="tab" aria-selected={open && tab === k} aria-controls={id} tabIndex={tab === k || (!tabs.includes(tab as SidebarTab) && i === 0) ? 0 : -1} className={open && tab === k ? 'is-active' : ''} onClick={() => (small && open && tab === k ? onOpenChange(false) : onTab(k))}>
              {icon(TAB_ICON[k])}
              <span>{t(TAB_LABEL[k])}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
