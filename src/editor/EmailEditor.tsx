import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent, MouseSensor, TouchSensor, pointerWithin, rectIntersection, useSensor, useSensors, KeyboardSensor, CollisionDetection } from '@dnd-kit/core';
import { sampleData as makeSampleData } from '../data/sample';
import type { DataSchema, RenderData } from '../data/types';
import { renderEmailInBrowser } from '../render/browser';
import type { RenderOptions, RenderResult } from '../render/render';
import { cloneWithNewIds, createBlock, createDesign, createRow } from '../schema/defaults';
import { normalizeDesign } from '../schema/normalize';
import { exportJson, type ExportJsonOptions } from '../schema/json';
import { tokensToCssVars, type EditorTokenOverrides } from './design/tokens';
import { ConfigContext, resolveConfig, type EditorConfig } from './config';
import { allBlocks, findBlock, findColumn, findRow, groupRows, insertBlock, insertRow, moveBlock, moveRow, removeBlock, removeGroup, removeRow } from '../schema/ops';
import type { BlockType, EmailDesign } from '../schema/types';
import { Canvas } from './Canvas';
import { CustomBlockDef, EditorContext, EditorCtx, FontOption, MergeTag, SavedRow, Selection } from './context';
import { QualityPanel } from './QualityPanel';
import { checkDesign } from '../quality/check';
import { copySelection, pasteClipboard } from './clipboard';
import { buildMergeTags } from './dataOptions';
import { useHistory } from './history';
import { Inspector } from './Inspector';
import { BLOCK_META } from './meta';
import { Preview } from './Preview';
import { Sidebar } from './Sidebar';
import type { ComponentStore, ThemeStore } from '../library/types';
import { applyTheme, designUsesTokens, resolveTheme } from '../theme/apply';
import type { ResolvedTheme, ThemeContent } from '../theme/types';
import { useResolvedTheme } from './hooks';
import { HistoryPanel, type VersionSource } from './VersionHistory';
import { ShortcutsDialog } from './Shortcuts';
import { versionLabel } from '../library/versions';
import { useSheetSwipe, useTypingBar } from './mobile';

export interface EmailEditorProps {
  /** Initial design. Changing it later replaces the design and clears history. */
  value?: EmailDesign | null;
  onChange?: (design: EmailDesign) => void;
  /** Fields of the record the email is about; drives the field, repeater and merge tag pickers. */
  dataSchema?: DataSchema | null;
  /** Data for the canvas and preview. Defaults to generated sample data from the schema. */
  sampleData?: RenderData | null;
  /** Extra merge tags for the text toolbar (e.g. {{unsubscribe_url}}). */
  mergeTags?: MergeTag[];
  /** Prefix for item merge tags. Default "item". */
  tokenPrefix?: string;
  /** Upload an image and resolve to its public URL. Without it, users paste URLs. */
  onUploadImage?: (file: File) => Promise<string>;
  savedRows?: SavedRow[];
  onSaveRow?: (row: SavedRow) => void;
  readOnly?: boolean;
  /** Block types added by your app (plugin API). */
  customBlocks?: CustomBlockDef[];
  /** Fonts offered in font pickers, on top of the web-safe stacks. Web fonts carry a stylesheet URL. */
  fonts?: FontOption[];
  /**
   * May this user lock and unlock rows and blocks? Default true. When false,
   * locked rows and blocks can't be edited, moved or deleted.
   */
  canLock?: boolean;
  /** Merge tags your send pipeline fills (e.g. "unsubscribe_url"); the quality check won't flag them. */
  knownTags?: string[];
  /**
   * Your central component library. Enables the Components tab, linked rows
   * on the canvas, version picking and detach.
   */
  components?: ComponentStore | null;
  /** Called when the user clicks "Edit component" on a linked row. */
  onEditComponent?: (componentId: string, version: number) => void;
  /**
   * Saved versions of this email. Enables the History panel: compare any
   * version with the current email, side by side, and restore it (an undoable
   * edit). Use templateVersions(store, templateId) with a TemplateStore.
   */
  versions?: VersionSource | null;
  /** Called after the user restores a version (the design has changed; save it as you would any edit). */
  onRestoreVersion?: (version: number) => void;
  /**
   * Your theme store. Enables the theme picker, variants and surfaces, and
   * draws the canvas in the design's theme.
   */
  themes?: ThemeStore | null;
  /** Draw and export with this theme instead of loading design.theme (e.g. while editing a theme). */
  theme?: ThemeContent | ResolvedTheme | null;
  /**
   * Which built-in top bar controls to show. false hides the whole bar, so your
   * app can drive undo, redo, viewport, check and preview through the ref.
   * Default: all shown.
   */
  toolbar?: false | ToolbarOptions;
  /**
   * The editor's look: a built-in or custom theme, token overrides and density.
   * All styling goes through design tokens (--mb-*), so this restyles every part
   * of the editor. Your own CSS on .mb-editor works too.
   */
  appearance?: EditorAppearance;
  /**
   * Text (translations), icons, which blocks and panels show, and slots for your
   * own UI. See EditorConfig.
   */
  config?: EditorConfig;
  /** Your own controls on the right of the top bar (e.g. your app's save button). */
  toolbarExtra?: React.ReactNode;
  /** Canvas viewport, controlled. Use with onViewportChange. */
  viewport?: EditorViewport;
  /** Starting viewport when uncontrolled. Default 'desktop'. */
  defaultViewport?: EditorViewport;
  onViewportChange?: (viewport: EditorViewport) => void;
  /** Called when undo or redo becomes available or unavailable. */
  onHistoryChange?: (state: { canUndo: boolean; canRedo: boolean }) => void;
  /** Called when the user selects the body, a row, a column, a group or a block. */
  onSelectionChange?: (selection: Selection) => void;
  className?: string;
  style?: React.CSSProperties;
}

export interface EditorAppearance {
  /**
   * 'light' (default), 'dark', 'system' (follows the OS), or the name of your own
   * theme, set as data-mb-theme so your CSS can target [data-mb-theme="name"].
   */
  theme?: 'light' | 'dark' | 'system' | (string & {});
  /** Token values to change, e.g. { color: { accent: '#e11d48' }, radius: { md: '2px' } }. */
  tokens?: EditorTokenOverrides;
  /** 'compact' gives smaller controls and narrower panels. */
  density?: 'comfortable' | 'compact';
}

/** 'desktop' is the email's own width, 'mobile' is 375px, or give any width in px. */
export type EditorViewport = 'desktop' | 'mobile' | { width: number };

export interface ToolbarOptions {
  history?: boolean;
  viewport?: boolean;
  sampleData?: boolean;
  check?: boolean;
  preview?: boolean;
  /** The History button (only shown when `versions` is set). */
  versions?: boolean;
  /** The keyboard shortcuts button. */
  shortcuts?: boolean;
}

/** Width below which emails switch to their mobile layout (stacked columns, mobile-only blocks). */
export const MOBILE_BREAKPOINT = 480;
export const MOBILE_WIDTH = 375;

export function viewportWidth(viewport: EditorViewport, emailWidth: number): number {
  if (viewport === 'mobile') return MOBILE_WIDTH;
  if (viewport === 'desktop') return emailWidth;
  return Math.max(200, Math.min(2000, Math.round(viewport.width)));
}

export interface EmailEditorHandle {
  /** The current design object. */
  getDesign: () => EmailDesign;
  /** Replace the design (clears undo history). */
  setDesign: (design: EmailDesign) => void;
  /** The current design as a JSON string, ready for your app to store. */
  exportJson: (opts?: ExportJsonOptions) => string;
  /**
   * Render the current design to HTML in the browser, with the editor's settings
   * (custom blocks, components, themes). Pass `theme` with a whole theme object to
   * render in that theme, and `data` to fill merge tags.
   */
  exportHtml: (opts?: RenderOptions) => Promise<RenderResult>;
  /** Render any design (not only the one being edited) with the editor's settings. */
  renderHtml: (design: EmailDesign, opts?: RenderOptions) => Promise<RenderResult>;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  /** Forget undo and redo steps, e.g. after your app saved. */
  clearHistory: () => void;
  getViewport: () => EditorViewport;
  setViewport: (viewport: EditorViewport) => void;
  getSelection: () => Selection;
  select: (selection: Selection) => void;
  /** Open or close the preview (rendered HTML, plain text, dark mode). */
  openPreview: () => void;
  closePreview: () => void;
  /** Open or close the accessibility and email client check panel. */
  openCheck: () => void;
  closeCheck: () => void;
  /** Open or close the version history panel (needs the versions prop). */
  openHistory: () => void;
  closeHistory: () => void;
  /** Show the keyboard shortcuts dialog. */
  openShortcuts: () => void;
  /** Load the version list again, e.g. after your app saved a new version. */
  reloadHistory: () => void;
}

const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

export const EmailEditor = forwardRef<EmailEditorHandle, EmailEditorProps>(function EmailEditor(props, ref) {
  const { value, onChange, dataSchema = null, mergeTags: extraTags, tokenPrefix = 'item', onUploadImage, savedRows = [], onSaveRow, readOnly = false, toolbar = {}, appearance, config, toolbarExtra, viewport: viewportProp, defaultViewport = 'desktop', onViewportChange, onHistoryChange, onSelectionChange, className, style, customBlocks: customList, fonts = [], canLock = true, knownTags, components = null, onEditComponent, versions = null, onRestoreVersion, themes = null, theme: themeProp = null } = props;
  const cfg = useMemo(() => resolveConfig(config), [config]);
  const customBlocks = useMemo(() => Object.fromEntries((customList ?? []).map((d) => [d.kind, d])), [customList]);
  const renderers = useMemo(() => Object.fromEntries((customList ?? []).map((d) => [d.kind, { toHtml: d.toHtml, toMjml: d.toMjml }])), [customList]);
  /** The right-hand panel when it isn't the inspector. */
  const [panel, setPanel] = useState<'check' | 'history' | null>(null);
  const checkOpen = panel === 'check';
  const setCheckOpen = (open: boolean) => setPanel(open ? 'check' : null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [historyTick, setHistoryTick] = useState(0);
  /** Bumped to move focus into the palette search. */
  const [searchTick, setSearchTick] = useState(0);
  const history = useHistory<EmailDesign>(normalizeDesign(value ?? createDesign()).design, onChange);
  const design = history.value;
  const [selection, setSelectionState] = useState<Selection>({ kind: 'body' });
  const selectionCb = useRef(onSelectionChange);
  selectionCb.current = onSelectionChange;
  const setSelection = useCallback((s: Selection) => {
    setSelectionState(s);
    selectionCb.current?.(s);
  }, []);
  const [ownViewport, setOwnViewport] = useState<EditorViewport>(defaultViewport);
  const viewport = viewportProp ?? ownViewport;
  const setViewport = useCallback((v: EditorViewport) => {
    if (viewportProp === undefined) setOwnViewport(v);
    onViewportChange?.(v);
  }, [viewportProp, onViewportChange]);
  const canvasWidth = viewportWidth(viewport, history.value.body.width);
  const device: 'desktop' | 'mobile' = canvasWidth < MOBILE_BREAKPOINT ? 'mobile' : 'desktop';
  const show = (k: keyof ToolbarOptions) => toolbar !== false && toolbar[k] !== false;
  const [showData, setShowData] = useState(true);
  const [preview, setPreview] = useState(false);
  const [dragLabel, setDragLabel] = useState<string | null>(null);
  /** On narrow screens the sidebar and inspector slide over the canvas; this is the open one. */
  const [drawer, setDrawer] = useState<'sidebar' | 'inspector' | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  /** Polite announcement for screen readers, and an optional visible toast with Undo. */
  const [notice, setNotice] = useState<{ text: string; undo?: boolean; key: number } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>();
  const announce = useCallback((text: string, undo = false) => {
    clearTimeout(noticeTimer.current);
    setNotice({ text, undo, key: Date.now() });
    noticeTimer.current = setTimeout(() => setNotice(null), undo ? 6000 : 2500);
  }, []);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  // Drawers (narrow screens) behave as dialogs: focus moves in, Tab stays inside, and focus returns on close.
  const drawerOpener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!drawer) {
      const back = drawerOpener.current;
      drawerOpener.current = null;
      if (back && rootRef.current?.contains(back)) back.focus({ preventScroll: true });
      return;
    }
    if (!drawerOpener.current) drawerOpener.current = document.activeElement as HTMLElement | null;
    const panel = rootRef.current?.querySelector<HTMLElement>(drawer === 'sidebar' ? '.mb-drawer-start' : '.mb-drawer-end');
    const id = setTimeout(() => panel?.querySelector<HTMLElement>('.mb-drawer-head button')?.focus({ preventScroll: true }), 40);
    return () => clearTimeout(id);
  }, [drawer]);
  const trapFocus = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab' || !drawer) return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const [first, last] = [items[0], items[items.length - 1]];
    if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
    else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
  };
  /** Set before undo/redo so the change isn't reported as an add or delete. */
  const fromHistory = useRef(false);

  useEffect(() => {
    if (value && value !== design) history.reset(normalizeDesign(value).design);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const sample = useMemo(() => props.sampleData ?? (dataSchema ? makeSampleData(dataSchema) : null), [props.sampleData, dataSchema]);
  const data = useMemo(() => (showData && sample ? { ...sample, itemPrefixes: sample.itemPrefixes ?? [tokenPrefix] } : null), [showData, sample, tokenPrefix]);
  const mergeTags = useMemo(() => buildMergeTags(dataSchema, extraTags, tokenPrefix), [dataSchema, extraTags, tokenPrefix]);

  const loaded = useResolvedTheme(themeProp ? null : themes, design.theme);
  const theme: ResolvedTheme | null = useMemo(() => {
    if (themeProp) return 'sources' in themeProp ? (themeProp as ResolvedTheme) : resolveTheme(themeProp as ThemeContent, { id: design.theme?.themeId, overrides: design.theme?.overrides });
    if (loaded.data) return loaded.data;
    return design.theme || designUsesTokens(design) ? resolveTheme(null, { overrides: design.theme?.overrides }) : null;
  }, [themeProp, loaded.data, design]);
  const view = useMemo(() => (theme ? applyTheme(design, theme).design : design), [design, theme]);

  const update = useCallback((fn: (d: EmailDesign) => EmailDesign, mergeKey?: string) => {
    if (!readOnly) history.set(fn, mergeKey);
  }, [history, readOnly]);

  const renderWith = useCallback(
    (d: EmailDesign, opts?: RenderOptions) =>
      renderEmailInBrowser(d, { tokenPrefix, customBlocks: renderers, ...(components ? { components } : {}), ...(themes ? { themes } : {}), ...(themeProp ? { theme: themeProp } : {}), ...opts }),
    [tokenPrefix, renderers, components, themes, themeProp]
  );

  const undo = useCallback(() => {
    if (!history.canUndo) return;
    fromHistory.current = true;
    history.undo();
    announce(cfg.t('Undone'));
  }, [history, announce, cfg]);
  const redo = useCallback(() => {
    if (!history.canRedo) return;
    fromHistory.current = true;
    history.redo();
    announce(cfg.t('Redone'));
  }, [history, announce, cfg]);

  // Feedback for structural changes: reveal what was added, offer Undo for what was removed.
  const prevDesign = useRef(design);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  useEffect(() => {
    const prev = prevDesign.current;
    prevDesign.current = design;
    if (prev === design) return;
    if (fromHistory.current) {
      fromHistory.current = false;
      return;
    }
    const [pb, nb, pr, nr] = [allBlocks(prev).length, allBlocks(design).length, prev.rows.length, design.rows.length];
    if (nr < pr) announce(cfg.t(pr - nr > 1 ? '{n} rows deleted' : 'Row deleted', { n: pr - nr }), true);
    else if (nb < pb) announce(cfg.t('Block deleted'), true);
    else if (nb > pb || nr > pr) {
      const sel = selectionRef.current;
      const id = sel.kind === 'block' || sel.kind === 'row' || sel.kind === 'group' ? sel.id : null;
      const kind = sel.kind === 'block' ? findBlock(design, sel.id)?.block : null;
      const label = kind ? cfg.t(kind.type === 'custom' ? customBlocks[(kind.props as { kind: string }).kind]?.label ?? 'Block' : BLOCK_META[kind.type]?.label ?? 'Block') : cfg.t('Row');
      announce(cfg.t('{label} added', { label }));
      if (id) {
        // After the canvas renders it: scroll it into view and flash its outline.
        setTimeout(() => {
          const el = rootRef.current?.querySelector<HTMLElement>(`.mb-canvas [data-node-id="${CSS.escape(id)}"]`);
          if (!el) return;
          const r = el.getBoundingClientRect();
          const box = el.closest('.mb-canvas')?.getBoundingClientRect();
          if (!box || r.top < box.top + 48 || r.bottom > box.bottom - 24) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          el.classList.add('is-flash');
          setTimeout(() => el.classList.remove('is-flash'), 1200);
        }, 60);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design]);

  const historyCb = useRef(onHistoryChange);
  historyCb.current = onHistoryChange;
  useEffect(() => {
    historyCb.current?.({ canUndo: history.canUndo, canRedo: history.canRedo });
  }, [history.canUndo, history.canRedo]);

  useImperativeHandle(ref, () => ({
    getDesign: () => design,
    setDesign: (d) => history.reset(normalizeDesign(d).design),
    exportJson: (opts) => exportJson(design, opts),
    exportHtml: (opts) => renderWith(design, opts),
    renderHtml: (d, opts) => renderWith(normalizeDesign(d).design, opts),
    undo: () => undo(),
    redo: () => redo(),
    canUndo: () => history.canUndo,
    canRedo: () => history.canRedo,
    clearHistory: () => history.reset(design),
    getViewport: () => viewport,
    setViewport,
    getSelection: () => selection,
    select: setSelection,
    openPreview: () => setPreview(true),
    closePreview: () => setPreview(false),
    openCheck: () => setPanel('check'),
    closeCheck: () => setPanel((p) => (p === 'check' ? null : p)),
    openHistory: () => versions && setPanel('history'),
    closeHistory: () => setPanel((p) => (p === 'history' ? null : p)),
    openShortcuts: () => setShortcutsOpen(true),
    reloadHistory: () => setHistoryTick((n) => n + 1),
  }), [versions, design, history, renderWith, viewport, setViewport, selection, setSelection]);

  const isLocked = useCallback(
    (id: string) => {
      if (canLock) return false;
      for (const r of design.rows) {
        if (r.id === id) return !!r.locked;
        for (const c of r.columns) {
          if (c.id === id) return !!r.locked;
          const b = c.blocks.find((x) => x.id === id);
          if (b) return !!(r.locked || b.locked);
        }
      }
      return false;
    },
    [design, canLock]
  );

  // Where a click-to-add block goes: after the selected block, into the selected column, or a new row.
  const target = (): { columnId: string; index: number } | null => {
    if (selection.kind === 'block') {
      const loc = findBlock(design, selection.id);
      if (loc) return { columnId: loc.column.id, index: loc.blockIndex + 1 };
    }
    if (selection.kind === 'column') {
      const c = findColumn(design, selection.id);
      if (c) return { columnId: selection.id, index: c.column.blocks.length };
    }
    return null;
  };
  const rowIndexAfterSelection = () => {
    if (selection.kind === 'row') return (findRow(design, selection.id)?.index ?? design.rows.length - 1) + 1;
    if (selection.kind === 'block') {
      const loc = findBlock(design, selection.id);
      if (loc) return design.rows.indexOf(loc.row) + 1;
    }
    return design.rows.length;
  };

  const addBlock = (type: BlockType | `custom:${string}`, at?: { columnId: string; index: number } | null) => {
    let block;
    if (type.startsWith('custom:')) {
      const def = customBlocks[type.slice(7)];
      if (!def) return;
      block = createBlock('custom', { kind: def.kind, values: JSON.parse(JSON.stringify(def.defaults ?? {})) });
    } else block = createBlock(type as BlockType);
    if (at && isLocked(at.columnId)) return;
    const t = at ?? target();
    if (t) update((d) => insertBlock(d, t.columnId, t.index, block));
    else update((d) => insertRow(d, createRow([1], [[block]]), rowIndexAfterSelection()));
    setSelection({ kind: 'block', id: block.id });
  };
  const addRow = (cells: number[], index = rowIndexAfterSelection()) => {
    const row = createRow(cells);
    update((d) => insertRow(d, row, index));
    setSelection({ kind: 'row', id: row.id });
  };
  const addGroup = (index = rowIndexAfterSelection()) => {
    const a = createRow([1]);
    const b = createRow([1, 1]);
    let groupId: string | null = null;
    update((d) => {
      let next = insertRow(insertRow(d, a, index), b, index + 1);
      // Rows inserted inside another group would join it; groups don't nest.
      next = { ...next, rows: next.rows.map((r) => (r.id === a.id || r.id === b.id ? { ...r, group: null } : r)) };
      const g = groupRows(next, [a.id, b.id]);
      groupId = g.groupId;
      return g.design;
    });
    setTimeout(() => groupId && setSelection({ kind: 'group', id: groupId }));
  };
  const addSaved = (id: string, index = rowIndexAfterSelection()) => {
    const s = savedRows.find((x) => x.id === id);
    if (!s) return;
    const row = cloneWithNewIds(s.row);
    update((d) => insertRow(d, row, index));
    setSelection({ kind: 'row', id: row.id });
  };

  // Mouse drags start after 4px; touch drags after a short press, so a swipe still scrolls the palette and canvas.
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }), useSensor(KeyboardSensor));

  const onDragStart = (e: DragStartEvent) => {
    const id = String(e.active.id);
    setDrawer(null);
    if (id.startsWith('palette-block:custom:')) setDragLabel(customBlocks[id.slice(21)]?.label ?? 'Block');
    else if (id.startsWith('palette-block:')) setDragLabel(cfg.t(BLOCK_META[id.slice(14) as BlockType]?.label ?? 'Block'));
    else if (id.startsWith('palette-row:') || id.startsWith('palette-saved-row:')) setDragLabel('Row');
    else if (id === 'palette-group') setDragLabel('Repeating group');
    else if (id.startsWith('row:')) setDragLabel('Row');
    else setDragLabel('Block');
  };

  const onDragEnd = (e: DragEndEvent) => {
    setDragLabel(null);
    const active = String(e.active.id);
    const over = e.over ? String(e.over.id) : null;
    if (!over) return;
    if (over.startsWith('blockslot:')) {
      const [, columnId, idx] = over.split(':');
      const index = Number(idx);
      if (isLocked(columnId)) return;
      if (active.startsWith('palette-block:')) addBlock(active.slice(14) as BlockType, { columnId, index });
      else if (active.startsWith('block:')) {
        const id = active.slice(6);
        if (isLocked(id)) return;
        update((d) => moveBlock(d, id, columnId, index));
        setSelection({ kind: 'block', id });
      }
      return;
    }
    if (over.startsWith('rowslot:')) {
      const index = Number(over.slice(8));
      if (active === 'palette-group') addGroup(index);
      else if (active.startsWith('palette-row:')) addRow(active.slice(12).split(',').map(Number), index);
      else if (active.startsWith('palette-saved-row:')) addSaved(active.slice(18), index);
      else if (active.startsWith('row:')) {
        if (!isLocked(active.slice(4))) update((d) => moveRow(d, active.slice(4), index));
      } else if (active.startsWith('palette-block:')) {
        const row = createRow([1]);
        update((d) => insertRow(d, row, index));
        addBlock(active.slice(14) as BlockType, { columnId: row.columns[0].id, index: 0 });
      } else if (active.startsWith('block:')) {
        if (isLocked(active.slice(6))) return;
        // Dropping a block between rows wraps it in a new row.
        const id = active.slice(6);
        update((d) => {
          const loc = findBlock(d, id);
          if (!loc) return d;
          return insertRow(removeBlock(d, id), createRow([1], [[loc.block]]), index);
        });
      }
    }
  };

  // Keys act only when the editor is in use: focus inside it, or nothing focused after a click in it.
  // Keys typed in the host page around the editor are left alone.
  const engaged = useRef(false);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      engaged.current = !!rootRef.current?.contains(e.target as Node);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, []);

  // Keyboard: undo / redo / delete selected / escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const inEditor = !!rootRef.current?.contains(el) || ((el === document.body || el === document.documentElement) && engaged.current);
      if (!inEditor) return;
      const typing = el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === 'y' && !typing) {
        e.preventDefault();
        redo();
      } else if (mod && !typing && ['c', 'x', 'v', 'd'].includes(e.key.toLowerCase()) && !readOnly) {
        const k = e.key.toLowerCase();
        if (k === 'v') {
          e.preventDefault();
          const r = pasteClipboard(design, selection);
          if (r) {
            update(() => r.design);
            setSelection(r.selection);
          }
          return;
        }
        if (selection.kind !== 'block' && selection.kind !== 'row') return;
        e.preventDefault();
        if (k === 'c' || k === 'x') copySelection(design, selection);
        if (k === 'x' && !isLocked(selection.id)) {
          update((d) => (selection.kind === 'block' ? removeBlock(d, selection.id) : removeRow(d, selection.id)));
          setSelection({ kind: 'body' });
        }
        if (k === 'd' && !isLocked(selection.id)) {
          copySelection(design, selection);
          const r = pasteClipboard(design, selection);
          if (r) {
            update(() => r.design);
            setSelection(r.selection);
          }
        }
      } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !typing && !readOnly) {
        e.preventDefault();
        const dir = e.key === 'ArrowUp' ? -1 : 1;
        if (isLocked(selection.kind === 'body' ? '' : selection.id)) return;
        if (selection.kind === 'row') {
          const i = design.rows.findIndex((r) => r.id === selection.id);
          if (i >= 0) update((d) => moveRow(d, selection.id, dir === 1 ? i + 2 : Math.max(0, i - 1)));
        } else if (selection.kind === 'block') {
          const loc = findBlock(design, selection.id);
          if (!loc) return;
          const i = loc.blockIndex;
          if (dir === -1 && i === 0) {
            // Move into the previous row's last column.
            const ri = design.rows.indexOf(loc.row);
            const prev = design.rows[ri - 1];
            if (prev && !isLocked(prev.id)) {
              const col = prev.columns[prev.columns.length - 1];
              update((d) => moveBlock(d, selection.id, col.id, col.blocks.length));
            }
          } else if (dir === 1 && i === loc.column.blocks.length - 1) {
            const ri = design.rows.indexOf(loc.row);
            const next = design.rows[ri + 1];
            if (next && !isLocked(next.id)) update((d) => moveBlock(d, selection.id, next.columns[0].id, 0));
          } else update((d) => moveBlock(d, selection.id, loc.column.id, dir === 1 ? i + 2 : i - 1));
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && !readOnly) {
        if (selection.kind !== 'body' && isLocked(selection.id)) return;
        if (selection.kind === 'block') {
          update((d) => removeBlock(d, selection.id));
          setSelection({ kind: 'body' });
        } else if (selection.kind === 'row') {
          update((d) => removeRow(d, selection.id));
          setSelection({ kind: 'body' });
        } else if (selection.kind === 'group') {
          update((d) => removeGroup(d, selection.id));
          setSelection({ kind: 'body' });
        }
      } else if (e.key === '?' && !typing && !mod) {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (e.key === '/' && !typing && !mod && !readOnly && config?.sidebar !== false) {
        e.preventDefault();
        if (rootRef.current && rootRef.current.offsetWidth <= 960) setDrawer('sidebar');
        setSearchTick((n) => n + 1);
      } else if (e.key === 'Escape' && !typing) setSelection({ kind: 'body' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [config, history, undo, redo, selection, update, readOnly, design, isLocked, components, onEditComponent]);

  const ctx: EditorCtx = {
    design,
    update,
    selection,
    select: setSelection,
    device,
    canvasWidth,
    schema: dataSchema,
    tokenPrefix,
    data,
    mergeTags,
    uploadImage: onUploadImage,
    savedRows,
    onSaveRow,
    readOnly,
    customBlocks,
    canLock,
    fonts,
    isLocked,
    components,
    onEditComponent,
    themes,
    theme,
    view,
  };

  const { t, icon } = cfg;
  const restoreVersion = (version: number, d: EmailDesign) => {
    fromHistory.current = true; // announce it ourselves, not as adds and deletes
    update(() => normalizeDesign(d).design);
    setSelection({ kind: 'body' });
    announce(t('Restored {v}', { v: versionLabel(version) }), true);
    onRestoreVersion?.(version);
  };
  const closeDrawer = useCallback(() => setDrawer(null), []);
  const swipe = useSheetSwipe(closeDrawer);
  const typingBar = useTypingBar(rootRef);
  const allKnownTags = useMemo(() => [...(knownTags ?? []), ...(extraTags ?? []).map((x) => x.value)], [knownTags, extraTags]);
  // A quick check (no rendering) for the count on the Check button.
  const problemCount = useMemo(() => (show('check') ? checkDesign(view, { schema: dataSchema, tokenPrefix, knownTags: allKnownTags }).filter((i) => i.level !== 'info') : []), [view, dataSchema, tokenPrefix, allKnownTags, toolbar]);
  const errorCount = problemCount.filter((i) => i.level === 'error').length;
  const slots = config?.slots ?? {};
  const panelTitle = checkOpen ? t('Check') : panel === 'history' ? t('Version history') : t('Settings');
  const hasSidebar = !readOnly && config?.sidebar !== false;
  const hasInspector = !readOnly && config?.inspector !== false;
  const tokenStyle = useMemo(() => (appearance?.tokens ? (tokensToCssVars(appearance.tokens) as React.CSSProperties) : null), [appearance?.tokens]);

  return (
    <ConfigContext.Provider value={cfg}>
    <EditorContext.Provider value={ctx}>
      <div
        ref={rootRef}
        className={`mb-editor${className ? ` ${className}` : ''}`}
        data-mb-theme={appearance?.theme ?? 'light'}
        data-mb-density={appearance?.density ?? 'comfortable'}
        onKeyDown={drawer ? (e) => { if (e.key === 'Escape') setDrawer(null); } : undefined}
        style={tokenStyle ? { ...tokenStyle, ...style } : style}
      >
        {toolbar !== false && (
        <div className="mb-topbar">
          <div className="mb-topbar-group mb-topbar-start">
            {hasSidebar && (
              <button type="button" className={`mb-btn mb-btn-ghost mb-drawer-toggle${drawer === 'sidebar' ? ' is-active' : ''}`} onClick={() => setDrawer(drawer === 'sidebar' ? null : 'sidebar')} aria-expanded={drawer === 'sidebar'} title={t('Add content')}>
                {icon('blocks')}<span className="mb-btn-label">{t('Add')}</span>
              </button>
            )}
            {slots.toolbarStart}
            {show('history') && (
              <div className="mb-btn-pair">
                <button type="button" className="mb-btn mb-btn-ghost" onClick={undo} disabled={!history.canUndo} title={t('Undo (Ctrl+Z)')} aria-label={t('Undo')}>{icon('undo')}<span className="mb-btn-label">{t('Undo')}</span></button>
                <button type="button" className="mb-btn mb-btn-ghost" onClick={redo} disabled={!history.canRedo} title={t('Redo (Ctrl+Shift+Z)')} aria-label={t('Redo')}>{icon('redo')}<span className="mb-btn-label">{t('Redo')}</span></button>
              </div>
            )}
          </div>
          {show('viewport') && (
            <div className="mb-topbar-group mb-topbar-center">
              <div className="mb-segmented" role="group" aria-label={t('Viewport')}>
                <button type="button" className={viewport === 'desktop' ? 'is-active' : ''} aria-pressed={viewport === 'desktop'} onClick={() => setViewport('desktop')} title={t('Desktop')}>{icon('desktop')}<span className="mb-btn-label">{t('Desktop')}</span></button>
                <button type="button" className={viewport === 'mobile' ? 'is-active' : ''} aria-pressed={viewport === 'mobile'} onClick={() => setViewport('mobile')} title={t('Mobile')}>{icon('mobile')}<span className="mb-btn-label">{t('Mobile')}</span></button>
                <button type="button" className={typeof viewport === 'object' ? 'is-active' : ''} aria-pressed={typeof viewport === 'object'} onClick={() => setViewport({ width: typeof viewport === 'object' ? viewport.width : canvasWidth })} title={t('Custom')}>{icon('customWidth')}<span className="mb-btn-label">{t('Custom')}</span></button>
              </div>
              {typeof viewport === 'object' && (
                <label className="mb-viewport-width" title={t('Canvas width in pixels')}>
                  <input type="number" min={200} max={2000} step={10} value={viewport.width} onChange={(e) => { const w = Number(e.target.value); if (w > 0) setViewport({ width: w }); }} aria-label={t('Canvas width')} />
                  <span>px</span>
                </label>
              )}
            </div>
          )}
          {toolbarExtra && <div className="mb-topbar-extra">{toolbarExtra}</div>}
          <div className="mb-topbar-group mb-topbar-end">
            {show('sampleData') && sample && (
              <label className="mb-toggle" title={t('Show sample values on the canvas instead of merge tags')}>
                <input type="checkbox" checked={showData} onChange={(e) => setShowData(e.target.checked)} aria-label={t('Sample data')} />
                <span className="mb-toggle-track" />
                <span className="mb-btn-label">{t('Sample data')}</span>
              </label>
            )}
            {show('check') && (
              <button type="button" className={`mb-btn mb-btn-ghost${checkOpen ? ' is-active' : ''}`} onClick={() => { setPanel(checkOpen ? null : 'check'); setDrawer(checkOpen ? null : 'inspector'); }} title={t('Accessibility and quality check')} aria-pressed={checkOpen}>
                {icon('check')}<span className="mb-btn-label">{t('Check')}</span>
                {problemCount.length > 0 && <span className={`mb-count${errorCount ? ' is-error' : ''}`} aria-label={t(problemCount.length === 1 ? '1 problem' : '{n} problems', { n: problemCount.length })}>{problemCount.length}</span>}
              </button>
            )}
            {show('versions') && versions && (
              <button type="button" className={`mb-btn mb-btn-ghost${panel === 'history' ? ' is-active' : ''}`} onClick={() => { const open = panel !== 'history'; setPanel(open ? 'history' : null); setDrawer(open ? 'inspector' : null); }} title={t('Version history')} aria-pressed={panel === 'history'}>
                {icon('history')}<span className="mb-btn-label">{t('History')}</span>
              </button>
            )}
            {show('shortcuts') && (
              <button type="button" className="mb-btn mb-btn-ghost mb-shortcuts-btn" onClick={() => setShortcutsOpen(true)} title={t('Keyboard shortcuts (?)')} aria-label={t('Keyboard shortcuts')}>
                {icon('keyboard')}
              </button>
            )}
            {hasInspector && (
              <button type="button" className={`mb-btn mb-btn-ghost mb-drawer-toggle${drawer === 'inspector' ? ' is-active' : ''}${selection.kind !== 'body' ? ' has-dot' : ''}`} onClick={() => setDrawer(drawer === 'inspector' ? null : 'inspector')} aria-expanded={drawer === 'inspector'} title={t('Settings')}>
                {icon('settings')}<span className="mb-btn-label">{t('Settings')}</span>
              </button>
            )}
            {show('preview') && <button type="button" className="mb-btn mb-btn-primary" onClick={() => setPreview(true)} title={t('Preview')}>{icon('preview')}<span className="mb-btn-label">{t('Preview')}</span></button>}
          </div>
        </div>
        )}
        <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragLabel(null)}>
          <div className={`mb-main${drawer ? ` has-drawer is-${drawer}-open` : ''}`}>
            {hasSidebar && (
              <div className={`mb-drawer mb-drawer-start${drawer === 'sidebar' ? ' is-open' : ''}`} {...swipe} {...(drawer === 'sidebar' ? { role: 'dialog', 'aria-modal': true, 'aria-label': t('Add content'), onKeyDown: trapFocus } : {})}>
                <div className="mb-drawer-head">
                  <span>{t('Add content')}</span>
                  <button type="button" className="mb-icon-btn" onClick={() => setDrawer(null)} aria-label={t('Close')}>{icon('close')}</button>
                </div>
                <div className="mb-sheet-grip" aria-hidden="true" />
                <Sidebar searchTick={searchTick} onAddBlock={(x) => { addBlock(x); setDrawer(null); }} onAddRow={(c) => { addRow(c); setDrawer(null); }} onAddSaved={(id) => { addSaved(id); setDrawer(null); }} onAddGroup={() => { addGroup(); setDrawer(null); }} />
              </div>
            )}
            <EditorContext.Provider value={{ ...ctx, design: view }}>
              <Canvas />
            </EditorContext.Provider>
            {(panel || hasInspector) && (
              <div className={`mb-drawer mb-drawer-end${drawer === 'inspector' ? ' is-open' : ''}`} {...swipe} {...(drawer === 'inspector' ? { role: 'dialog', 'aria-modal': true, 'aria-label': panelTitle, onKeyDown: trapFocus } : {})}>
                <div className="mb-sheet-grip" aria-hidden="true" />
                <div className="mb-drawer-head">
                  <span>{panelTitle}</span>
                  <button type="button" className="mb-icon-btn" onClick={() => setDrawer(null)} aria-label={t('Close')}>{icon('close')}</button>
                </div>
                {checkOpen ? (
                  <QualityPanel tokenPrefix={tokenPrefix} knownTags={allKnownTags} renderers={renderers} onClose={() => { setPanel(null); setDrawer(null); }} />
                ) : panel === 'history' && versions ? (
                  <HistoryPanel source={versions} reloadKey={historyTick} canRestore={!readOnly} render={renderWith} onRestore={restoreVersion} onClose={() => { setPanel(null); setDrawer(null); }} />
                ) : (
                  <Inspector />
                )}
              </div>
            )}
            {drawer && <div className="mb-drawer-backdrop" onClick={() => setDrawer(null)} aria-hidden="true" />}
            {notice?.undo && (
              <div className="mb-toast" key={notice.key}>
                <span>{notice.text}</span>
                <button type="button" className="mb-toast-action" onClick={() => { undo(); setNotice(null); }}>{t('Undo')}</button>
              </div>
            )}
            <div className="mb-sr-only" role="status" aria-live="polite">{notice?.text ?? ''}</div>
            {typingBar && (
              <div className="mb-typing-bar" style={{ bottom: typingBar.bottom }}>
                <button type="button" className="mb-btn mb-btn-primary" onMouseDown={(e) => e.preventDefault()} onClick={typingBar.done}>{t('Done')}</button>
              </div>
            )}
          </div>
          <DragOverlay dropAnimation={null}>{dragLabel ? <div className="mb-drag-overlay">{dragLabel}</div> : null}</DragOverlay>
        </DndContext>
        {shortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}
        {preview && <Preview design={design} theme={theme} data={sample ? { ...sample, itemPrefixes: sample.itemPrefixes ?? [tokenPrefix] } : null} tokenPrefix={tokenPrefix} customBlocks={renderers} onClose={() => setPreview(false)} />}
      </div>
    </EditorContext.Provider>
    </ConfigContext.Provider>
  );
});
