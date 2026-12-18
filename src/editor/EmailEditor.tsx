import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent, MouseSensor, TouchSensor, pointerWithin, rectIntersection, useSensor, useSensors, KeyboardSensor, CollisionDetection, Modifier } from '@dnd-kit/core';
import { sampleData as makeSampleData } from '../data/sample';
import type { DataSchema, RenderData } from '../data/types';
import { renderEmailInBrowser } from '../render/browser';
import type { RenderOptions, RenderResult } from '../render/render';
import { cloneWithNewIds, createBlock, createDesign, createRow } from '../schema/defaults';
import { normalizeDesign } from '../schema/normalize';
import { exportJson, type ExportJsonOptions } from '../schema/json';
import { tokensToCssVars, type EditorTokenOverrides } from './design/tokens';
import { ConfigContext, useResolvedConfig, type EditorConfig } from './config';
import { NumberDraft } from './controls';
import { allBlocks, endOfContent, parentOf, findBlock, findColumn, findRow, groupRows, insertBlock, insertRow, moveBlock, moveRow, removeBlock, removeGroup, removeRow } from '../schema/ops';
import type { BlockType, EmailDesign } from '../schema/types';
import { Canvas } from './Canvas';
import { CustomBlockDef, EditorContext, EditorCtx, FontOption, MergeTag, SavedRow, Selection } from './context';
import { QualityPanel } from './QualityPanel';
import { checkDesign, type Issue } from '../quality/check';
import { copySelection, pasteClipboard } from './clipboard';
import { buildMergeTags } from './dataOptions';
import { useHistory } from './history';
import { Inspector } from './Inspector';
import { BLOCK_META } from './meta';
import { Sidebar } from './Sidebar';
import type { ComponentCatalog, SaveComponentRequest, ThemeCatalog } from '../library/types';
import { applyTheme, designUsesTokens, resolveTheme } from '../theme/apply';
import type { ResolvedTheme, ThemeContent } from '../theme/types';
import { useResolvedTheme } from './hooks';
import { ShortcutsDialog } from './Shortcuts';
import { useSheetSwipe, useTypingBar } from './mobile';
import { TranslationsPanel } from './TranslationsPanel';
import { DataPanel } from './DataPanel';
import { defaultLanguage, editInLanguage, listLanguages, localizeDesign } from '../api/translations';
import { ToolbarMenu, type ToolbarMenuItem } from './Menu';
import { languageName } from './langCodes';
import { trapTab } from './dialog';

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
   * Your central component library (read only). Enables the Components tab, linked rows
   * on the canvas, version picking and detach.
   */
  components?: ComponentCatalog | null;
  /** Called when the user clicks "Edit component" on a linked row. */
  onEditComponent?: (componentId: string, version: number) => void;
  /**
   * Called when the user saves rows as a central component. Store it in your
   * system and return the component id and the version it became. Without
   * it, "Save as central component" is hidden.
   */
  onSaveComponent?: (request: SaveComponentRequest) => Promise<{ componentId: string; version: number }>;
  /**
   * The subject line, owned by your app. When given, Email settings shows it
   * with merge tag help and reports edits through onSubjectChange; the editor
   * never stores it in the design.
   */
  subject?: string;
  onSubjectChange?: (subject: string) => void;
  /** Called when someone switches Light/Dark/System or density in the More menu, so your app can remember it. */
  onAppearanceChange?: (appearance: { theme: string; density: 'comfortable' | 'compact' }) => void;
  /**
   * Your theme catalog (read only). Enables the theme picker, variants and surfaces, and
   * draws the canvas in the design's theme.
   */
  themes?: ThemeCatalog | null;
  /** Draw and export with this theme instead of loading design.theme (e.g. while editing a theme). */
  theme?: ThemeContent | ResolvedTheme | null;
  /**
   * Which editor bar controls to show. false hides the whole bar, so your
   * app can drive undo, redo, viewport and check through the ref.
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
  /** Your own controls, on the left of the top bar (e.g. your app's save button). Use ToolbarMenu to keep several behind one button. */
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
  /** The problems chip that jumps between problems on the canvas. */
  problems?: boolean;
  /** Light/Dark/System and density in the More menu. */
  appearance?: boolean;
  /** The keyboard shortcuts button. */
  shortcuts?: boolean;
  /** The Languages button: language versions of the email. */
  languages?: boolean;
  /** The Data button: what data the email needs, and a data check. */
  data?: boolean;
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
  /** Open or close the accessibility and email client check panel. */
  openCheck: () => void;
  closeCheck: () => void;
  /** Show the keyboard shortcuts dialog. */
  openShortcuts: () => void;
  /** Open or close the Languages panel. */
  openLanguages: () => void;
  closeLanguages: () => void;
  /** The language shown on the canvas (null: the main language). */
  getLanguage: () => string | null;
  /** Show a language version on the canvas; edits to words, links and images then go to it. */
  setLanguage: (language: string | null) => void;
  /** Open or close the "Data this email needs" panel. */
  openData: () => void;
  closeData: () => void;
}

/**
 * The drop target under the pointer, else the one nearest the pointer (within
 * 240px), so dropping on the middle of a block lands in the gap next to it.
 * Measured from the pointer rather than the dragged chip, which can sit away
 * from the cursor when dragging starts from a toolbar handle.
 */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  if (hits.length) return hits;
  const p = args.pointerCoordinates;
  if (!p) return rectIntersection(args);
  let best: (typeof args.droppableContainers)[number] | null = null;
  let bestDistance = Infinity;
  for (const c of args.droppableContainers) {
    const r = args.droppableRects.get(c.id);
    if (!r || c.disabled) continue;
    const dx = Math.max(r.left - p.x, 0, p.x - r.right);
    const dy = Math.max(r.top - p.y, 0, p.y - r.bottom);
    const d = Math.hypot(dx, dy);
    if (d < bestDistance) [best, bestDistance] = [c, d];
  }
  return best && bestDistance <= 240 ? [{ id: best.id, data: { droppableContainer: best, value: bestDistance } }] : [];
};

/** Keeps the drag chip next to the cursor wherever the drag started. */
function getEventCoordinates(e: Event): { x: number; y: number } | null {
  const t = (e as TouchEvent).touches?.[0] ?? (e as TouchEvent).changedTouches?.[0];
  if (t) return { x: t.clientX, y: t.clientY };
  const m = e as MouseEvent;
  return typeof m.clientX === 'number' ? { x: m.clientX, y: m.clientY } : null;
}

const chipAtCursor: Modifier = ({ activatorEvent, draggingNodeRect, transform }) => {
  const at = activatorEvent ? getEventCoordinates(activatorEvent) : null;
  if (!at || !draggingNodeRect) return transform;
  return { ...transform, x: transform.x + at.x - draggingNodeRect.left + 12, y: transform.y + at.y - draggingNodeRect.top + 12 };
};

export const EmailEditor = forwardRef<EmailEditorHandle, EmailEditorProps>(function EmailEditor(props, ref) {
  const { value, onChange, dataSchema = null, mergeTags: extraTags, tokenPrefix = 'item', onUploadImage, savedRows = [], onSaveRow, readOnly = false, toolbar = {}, appearance, config, toolbarExtra, viewport: viewportProp, defaultViewport = 'desktop', onViewportChange, onHistoryChange, onSelectionChange, className, style, customBlocks: customList, fonts = [], canLock = true, knownTags, components = null, onEditComponent, onSaveComponent, subject, onSubjectChange, onAppearanceChange, themes = null, theme: themeProp = null } = props;
  const cfg = useResolvedConfig(config);
  const uiLocale = cfg.locale;
  const customBlocks = useMemo(() => Object.fromEntries((customList ?? []).map((d) => [d.kind, d])), [customList]);
  const renderers = useMemo(() => Object.fromEntries((customList ?? []).map((d) => [d.kind, { toHtml: d.toHtml, toMjml: d.toMjml }])), [customList]);
  /** The right-hand panel when it isn't the inspector. */
  const [panel, setPanel] = useState<'check' | 'languages' | 'data' | null>(null);
  /** The language version shown and edited on the canvas; null is the main language. */
  const [editLang, setEditLang] = useState<string | null>(null);
  const checkOpen = panel === 'check';
  const setCheckOpen = (open: boolean) => setPanel(open ? 'check' : null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  /** Bumped to move focus into the palette search. */
  const [searchTick, setSearchTick] = useState(0);
  const history = useHistory<EmailDesign>(normalizeDesign(value ?? createDesign()).design, onChange);
  const design = history.value;
  const lang = editLang && design.translations?.[editLang] ? editLang : null;
  const langRef = useRef(lang);
  langRef.current = lang;
  /** What the canvas and inspector show: the design in the chosen language. */
  const shown = useMemo(() => (lang ? localizeDesign(design, lang) : design), [design, lang]);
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
  /** Room the canvas has; on a small screen the email shrinks to fit, like it would in a phone's mail app. */
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<number | null>(null);
  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const c = el.querySelector('.mb-canvas') as HTMLElement | null;
      const cs = c ? getComputedStyle(c) : null;
      const pad = cs ? parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) : 0;
      setRoom(Math.floor(el.clientWidth - pad));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const wanted = viewportWidth(viewport, history.value.body.width);
  const canvasWidth = viewport !== 'mobile' && room && room > 200 && room < wanted ? room : wanted;
  const device: 'desktop' | 'mobile' = canvasWidth < MOBILE_BREAKPOINT ? 'mobile' : 'desktop';
  const show = (k: keyof ToolbarOptions) => toolbar !== false && toolbar[k] !== false;
  const [showData, setShowData] = useState(true);
  /** Editor look: starts from the appearance prop, people can switch it in More. */
  const [look, setLookState] = useState({ theme: appearance?.theme ?? 'light', density: appearance?.density ?? 'comfortable' });
  useEffect(() => setLookState({ theme: appearance?.theme ?? 'light', density: appearance?.density ?? 'comfortable' }), [appearance?.theme, appearance?.density]);
  const setLook = (patch: Partial<typeof look>) => {
    const next = { ...look, ...patch };
    setLookState(next);
    onAppearanceChange?.(next as { theme: string; density: 'comfortable' | 'compact' });
  };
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
  const announceRef = useRef(announce);
  announceRef.current = announce;
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  /** While a language is shown, adding or moving content is off: it would change every language. */
  const structureLocked = () => {
    if (!langRef.current) return false;
    announce(cfg.t('Layout and style are shared by all languages. Switch to the main language to change them.'));
    return true;
  };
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
    if (drawer) trapTab(e, e.currentTarget);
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
  const view = useMemo(() => (theme ? applyTheme(shown, theme).design : shown), [shown, theme]);

  /** Set when an edit made while showing a language changed layout or style, which stay shared. */
  const dropped = useRef(false);
  const update = useCallback((fn: (d: EmailDesign) => EmailDesign, mergeKey?: string) => {
    if (readOnly) return;
    const l = langRef.current;
    if (!l) return history.set(fn, mergeKey);
    history.set((d) => {
      const r = editInLanguage(d, l, fn);
      if (r.dropped) dropped.current = true;
      return r.design;
    }, mergeKey ? `${l}:${mergeKey}` : undefined);
    setTimeout(() => {
      if (!dropped.current) return;
      dropped.current = false;
      announceRef.current(cfgRef.current.t('Layout and style are shared by all languages. Switch to the main language to change them.'));
    });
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
    openCheck: () => setPanel('check'),
    closeCheck: () => setPanel((p) => (p === 'check' ? null : p)),
    openShortcuts: () => setShortcutsOpen(true),
    openLanguages: () => setPanel('languages'),
    closeLanguages: () => setPanel((p) => (p === 'languages' ? null : p)),
    getLanguage: () => lang,
    setLanguage: (l) => setEditLang(l && l !== defaultLanguage(design) ? l : null),
    openData: () => setPanel('data'),
    closeData: () => setPanel((p) => (p === 'data' ? null : p)),
  }), [design, lang, history, renderWith, viewport, setViewport, selection, setSelection]);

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
    return endOfContent(design);
  };

  const addBlock = (type: BlockType | `custom:${string}`, at?: { columnId: string; index: number } | null) => {
    if (structureLocked()) return;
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
    if (structureLocked()) return;
    const row = createRow(cells);
    update((d) => insertRow(d, row, index));
    setSelection({ kind: 'row', id: row.id });
  };
  const addGroup = (index = rowIndexAfterSelection()) => {
    if (structureLocked()) return;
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
    if (structureLocked()) return;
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

  /** What a screen reader hears while dragging: block names and places, in the editor's language. */
  const dragName = (id: string): string => {
    const tr = cfg.t;
    if (id.startsWith('palette-block:custom:')) return tr(customBlocks[id.slice(21)]?.label ?? 'Block');
    if (id.startsWith('palette-block:')) return tr(BLOCK_META[id.slice(14) as BlockType]?.label ?? 'Block');
    if (id === 'palette-group') return tr('Repeating group');
    if (id.startsWith('palette-')) return tr('Row');
    if (id.startsWith('row:')) {
      const i = design.rows.findIndex((r) => r.id === id.slice(4));
      return i >= 0 ? tr('Row {n}', { n: i + 1 }) : tr('Row');
    }
    if (id.startsWith('block:')) {
      const loc = findBlock(design, id.slice(6));
      return loc ? tr(BLOCK_META[loc.block.type as BlockType]?.label ?? 'Block') : tr('Block');
    }
    return tr('Block');
  };
  const dropPlace = (id: string): string => {
    const tr = cfg.t;
    if (id.startsWith('rowslot:')) return tr('row position {n}', { n: Number(id.slice(8)) + 1 });
    if (id.startsWith('blockslot:')) {
      const [, columnId, idx] = id.split(':');
      const c = findColumn(design, columnId);
      const row = c ? design.rows.findIndex((r) => r.id === c.row.id) + 1 : 0;
      return tr('position {n} in row {row}', { n: Number(idx) + 1, row });
    }
    return tr('the email');
  };
  const dragAccessibility = {
    screenReaderInstructions: { draggable: cfg.t('To pick it up, press Space or Enter. Move it with the arrow keys, then press Space or Enter to drop it, or Escape to cancel.') },
    announcements: {
      onDragStart: ({ active }: { active: { id: string | number } }) => cfg.t('Picked up {item}.', { item: dragName(String(active.id)) }),
      onDragOver: ({ active, over }: { active: { id: string | number }; over: { id: string | number } | null }) =>
        over ? cfg.t('{item} is over {place}.', { item: dragName(String(active.id)), place: dropPlace(String(over.id)) }) : cfg.t('{item} is not over a place to drop.', { item: dragName(String(active.id)) }),
      onDragEnd: ({ active, over }: { active: { id: string | number }; over: { id: string | number } | null }) =>
        over ? cfg.t('{item} dropped at {place}.', { item: dragName(String(active.id)), place: dropPlace(String(over.id)) }) : cfg.t('{item} dropped where it was.', { item: dragName(String(active.id)) }),
      onDragCancel: ({ active }: { active: { id: string | number } }) => cfg.t('Moving {item} was cancelled.', { item: dragName(String(active.id)) }),
    },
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
      } else if (e.key === 'Escape' && !typing) setSelection(parentOf(design, selection));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [config, history, undo, redo, selection, update, readOnly, design, isLocked, components, onEditComponent]);

  const allKnownTags = useMemo(() => [...(knownTags ?? []), ...(extraTags ?? []).map((x) => x.value)], [knownTags, extraTags]);
  // A quick check (no rendering) for the count on the Check button.
  const allIssues = useMemo(() => (show('check') || show('problems') ? checkDesign(view, { schema: dataSchema, tokenPrefix, knownTags: allKnownTags }) : []), [view, dataSchema, tokenPrefix, allKnownTags, toolbar]);
  const problemCount = useMemo(() => allIssues.filter((i) => i.level !== 'info'), [allIssues]);
  const errorCount = problemCount.filter((i) => i.level === 'error').length;
  const warningCount = problemCount.length - errorCount;
  /** Problems by row or block, for the markers on the canvas. */
  const issuesByNode = useMemo(() => {
    const m = new Map<string, Issue[]>();
    for (const i of problemCount) if (i.nodeId && (i.nodeKind === 'block' || i.nodeKind === 'row')) m.set(i.nodeId, [...(m.get(i.nodeId) ?? []), i]);
    return m;
  }, [problemCount]);
  /** The marker whose details are open; closes when something else is selected. */
  const [openIssue, setOpenIssue] = useState<string | null>(null);
  useEffect(() => {
    if (openIssue && (selection.kind === 'body' || selection.id !== openIssue)) setOpenIssue(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection]);
  const nextProblem = () => {
    const ids = [...issuesByNode.keys()];
    if (!ids.length) return togglePanel('check');
    const at = openIssue ? ids.indexOf(openIssue) : -1;
    const id = ids[(at + 1) % ids.length];
    const kind = issuesByNode.get(id)![0].nodeKind;
    setSelection(kind === 'row' ? { kind: 'row', id } : { kind: 'block', id });
    setTimeout(() => setOpenIssue(id));
    setTimeout(() => rootRef.current?.querySelector(`.mb-canvas [data-node-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 30);
  };
  const ctx: EditorCtx = {
    design: shown,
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
    onSaveComponent,
    themes,
    theme,
    view,
    issues: show('problems') ? issuesByNode : undefined,
    openIssue,
    setOpenIssue,
    subject: subject !== undefined ? { value: subject, onChange: onSubjectChange } : undefined,
  };

  const { t, icon } = cfg;
  const closeDrawer = useCallback(() => setDrawer(null), []);
  const swipe = useSheetSwipe(closeDrawer);
  const typingBar = useTypingBar(rootRef);
  const slots = config?.slots ?? {};
  const panelTitle = checkOpen ? t('Check') : panel === 'languages' ? t('Languages') : panel === 'data' ? t('Data this email needs') : t('Settings');
  /** The right panel's tabs: settings, then each tool panel the toolbar offers. */
  const panelTabs: { id: typeof panel; label: string }[] = [
    { id: null, label: t('Settings') },
    ...(show('check') ? [{ id: 'check' as const, label: t('Check') }] : []),
    ...(show('data') ? [{ id: 'data' as const, label: t('Data') }] : []),
    ...(show('languages') ? [{ id: 'languages' as const, label: t('Languages') }] : []),
  ];
  const togglePanel = (p: 'languages' | 'data' | 'check') => {
    const open = panel !== p;
    setPanel(open ? p : null);
    setDrawer(open ? 'inspector' : null);
  };
  const change = useCallback((fn: (d: EmailDesign) => EmailDesign, mergeKey?: string) => !readOnly && history.set(fn, mergeKey), [history, readOnly]);
  const mainLang = defaultLanguage(design);
  const langSummaries = useMemo(() => listLanguages(design), [design]);
  const languageItems: ToolbarMenuItem[] = [
    { kind: 'heading', label: t('Show on canvas') },
    ...langSummaries.map((l): ToolbarMenuItem => ({
      kind: 'radio',
      label: languageName(l.code, l.name, uiLocale),
      hint: l.isDefault ? t('main') : `${l.total ? Math.round((l.done / l.total) * 100) : 100}%`,
      checked: (lang ?? mainLang) === l.code,
      onSelect: () => setEditLang(l.isDefault ? null : l.code),
    })),
    { kind: 'separator' },
    { label: langSummaries.length > 1 ? t('Manage languages…') : t('Add a language…'), icon: icon('globe'), onSelect: () => { setPanel('languages'); setDrawer('inspector'); } },
  ];
  // The More menu: the editor's own settings; on narrow screens also the tools that don't fit the bar.
  const narrow = 'mb-narrow-only';
  const moreItems: ToolbarMenuItem[] = [
    ...(show('sampleData') && sample ? [{ kind: 'check' as const, label: t('Sample data'), icon: icon('sampleData'), checked: showData, onChange: setShowData, className: narrow }] : []),
    ...(show('languages') ? [{ label: lang ? `${t('Languages')} (${lang})` : t('Languages'), icon: icon('globe'), onSelect: () => togglePanel('languages'), className: narrow }] : []),
    ...(show('data') ? [{ label: t('Data this email needs'), icon: icon('dataContract'), onSelect: () => togglePanel('data'), className: narrow }] : []),
    ...(show('viewport')
      ? [
          { kind: 'heading' as const, label: t('View'), className: 'mb-phone-only' },
          { kind: 'radio' as const, label: t('Desktop'), checked: viewport === 'desktop', onSelect: () => setViewport('desktop'), className: 'mb-phone-only' },
          { kind: 'radio' as const, label: t('Mobile'), checked: viewport === 'mobile', onSelect: () => setViewport('mobile'), className: 'mb-phone-only' },
          { kind: 'separator' as const, className: 'mb-phone-only' },
        ]
      : []),
    ...(show('appearance')
      ? [
          { kind: 'heading' as const, label: t('Editor appearance') },
          ...(['light', 'dark', 'system'] as const).map((v) => ({ kind: 'radio' as const, label: t(v === 'light' ? 'Light' : v === 'dark' ? 'Dark' : 'System'), checked: look.theme === v, onSelect: () => setLook({ theme: v }) })),
          { kind: 'check' as const, label: t('Compact'), checked: look.density === 'compact', onChange: (c: boolean) => setLook({ density: c ? 'compact' : 'comfortable' }) },
          { kind: 'separator' as const },
        ]
      : []),
    ...(show('shortcuts') ? [{ label: t('Keyboard shortcuts'), icon: icon('keyboard'), hint: '?', onSelect: () => setShortcutsOpen(true) }] : []),
  ];
  while (moreItems.length && (moreItems[moreItems.length - 1] as { kind?: string }).kind === 'separator') moreItems.pop();
  /** The More button shows on wide screens only when it holds something there. */
  const moreWide = moreItems.some((i) => !('className' in i && (i.className === narrow || i.className === 'mb-phone-only')) && (i as { kind?: string }).kind !== 'separator' && (i as { kind?: string }).kind !== 'heading');
  const hasSidebar = !readOnly && config?.sidebar !== false;
  const hasInspector = !readOnly && config?.inspector !== false;
  const tokenStyle = useMemo(() => (appearance?.tokens ? (tokensToCssVars(appearance.tokens) as React.CSSProperties) : null), [appearance?.tokens]);

  return (
    <ConfigContext.Provider value={cfg}>
    <EditorContext.Provider value={ctx}>
      <div
        ref={rootRef}
        className={`mb-editor${className ? ` ${className}` : ''}`}
        dir={cfg.dir}
        lang={cfg.locale}
        data-mb-theme={look.theme}
        data-mb-density={look.density}
        onKeyDown={drawer ? (e) => { if (e.key === 'Escape') setDrawer(null); } : undefined}
        style={{ ...tokenStyle, ...style, ...(typingBar ? ({ '--mb-keyboard-offset': `${typingBar.bottom}px` } as React.CSSProperties) : {}) }}
      >
        {toolbar !== false && (
        <div className={`mb-topbar${lang ? ' is-translating' : ''}`}>
          <div className="mb-topbar-group mb-topbar-start">
            {hasSidebar && (
              <button type="button" className={`mb-btn mb-btn-ghost mb-drawer-toggle${drawer === 'sidebar' ? ' is-active' : ''}`} onClick={() => setDrawer(drawer === 'sidebar' ? null : 'sidebar')} aria-expanded={drawer === 'sidebar'} title={t('Add content')} aria-label={t('Add content')}>
                {icon('blocks')}
              </button>
            )}
            {slots.toolbarStart}
            {show('history') && (
              <>
                <button type="button" className="mb-btn mb-btn-ghost" onClick={undo} disabled={!history.canUndo} title={t('Undo (Ctrl+Z)')} aria-label={t('Undo')}>{icon('undo')}</button>
                <button type="button" className="mb-btn mb-btn-ghost" onClick={redo} disabled={!history.canRedo} title={t('Redo (Ctrl+Shift+Z)')} aria-label={t('Redo')}>{icon('redo')}</button>
              </>
            )}
            {toolbarExtra && <div className="mb-topbar-extra">{toolbarExtra}</div>}
          </div>
          {show('viewport') && (
            <div className="mb-topbar-group mb-topbar-center">
              <div className="mb-segmented" role="group" aria-label={t('Viewport')}>
                <button type="button" className={viewport === 'desktop' ? 'is-active' : ''} aria-pressed={viewport === 'desktop'} onClick={() => setViewport('desktop')} title={t('Desktop')} aria-label={t('Desktop')}>{icon('desktop')}</button>
                <button type="button" className={viewport === 'mobile' ? 'is-active' : ''} aria-pressed={viewport === 'mobile'} onClick={() => setViewport('mobile')} title={t('Mobile')} aria-label={t('Mobile')}>{icon('mobile')}</button>
                <button type="button" className={`mb-viewport-custom${typeof viewport === 'object' ? ' is-active' : ''}`} aria-pressed={typeof viewport === 'object'} onClick={() => setViewport({ width: typeof viewport === "object" ? viewport.width : wanted })} title={t('Custom width')} aria-label={t('Custom')}>{icon('customWidth')}</button>
              </div>
              {typeof viewport === 'object' && (
                <label className="mb-viewport-width" title={t('Canvas width in pixels')}>
                  <NumberDraft min={200} max={2000} step={10} value={viewport.width} onChange={(w) => setViewport({ width: w })} ariaLabel={t('Canvas width')} />
                  <span>px</span>
                </label>
              )}
            </div>
          )}
          <div className="mb-topbar-group mb-topbar-end">
            {show('problems') && problemCount.length > 0 && (
              <button type="button" className={`mb-problems${errorCount ? ' is-error' : ''}`} onClick={nextProblem} title={t('Go to the next problem')}>
                {icon(errorCount ? 'error' : 'warning')}
                <span className="mb-problems-long">
                  {[errorCount ? t(errorCount === 1 ? '1 error' : '{n} errors', { n: errorCount }) : '', warningCount ? t(warningCount === 1 ? '1 warning' : '{n} warnings', { n: warningCount }) : ''].filter(Boolean).join(' · ')}
                </span>
                <span className="mb-problems-short">{problemCount.length}</span>
              </button>
            )}
            {show('sampleData') && sample && (
              <button type="button" className={`mb-btn mb-btn-ghost mb-wide-only${showData ? ' is-active' : ''}`} onClick={() => setShowData(!showData)} aria-pressed={showData} title={t('Show sample values on the canvas instead of merge tags')} aria-label={t('Sample data')}>
                {icon('sampleData')}
              </button>
            )}
            {show('languages') && (
              <ToolbarMenu
                className="mb-lang-menu"
                icon={<>{icon('globe')}<span className="mb-lang-current">{lang ? languageName(lang, design.translations?.[lang]?.name, uiLocale) : languageName(mainLang, undefined, uiLocale)}</span><span className="mb-lang-code-short">{(lang ?? mainLang).toUpperCase()}</span>{icon('chevronDown')}</>}
                label={`${(lang ?? mainLang).toUpperCase()} ${lang ? languageName(lang, design.translations?.[lang]?.name, uiLocale) : languageName(mainLang, undefined, uiLocale)}, ${t('language shown on the canvas')}`}
                active={panel === 'languages' || !!lang}
                items={languageItems}
              />
            )}
            {lang && (
              <button type="button" className="mb-btn mb-btn-primary mb-lang-back" onClick={() => setEditLang(null)} title={t('Show the main language again')}>
                {t('Back to {name}', { name: languageName(mainLang, undefined, uiLocale) })}
              </button>
            )}
            <span className="mb-topbar-sep" aria-hidden="true" />
            <div className="mb-tools">
              {show('data') && (
                <button type="button" className={`mb-btn mb-btn-ghost mb-wide-only${panel === 'data' ? ' is-active' : ''}`} onClick={() => togglePanel('data')} title={t('Data this email needs')} aria-label={t('Data this email needs')} aria-pressed={panel === 'data'}>
                  {icon('dataContract')}
                  <span className="mb-tool-label">{t('Data')}</span>
                </button>
              )}
              {show('check') && (
                <button type="button" className={`mb-btn mb-btn-ghost${checkOpen ? ' is-active' : ''}`} onClick={() => togglePanel('check')} title={t('Accessibility and quality check')} aria-label={problemCount.length ? `${t('Check')}: ${t(problemCount.length === 1 ? '1 problem' : '{n} problems', { n: problemCount.length })}` : t('Check')} aria-pressed={checkOpen}>
                  {icon('check')}
                  <span className="mb-tool-label">{t('Check')}</span>
                  {problemCount.length > 0 && <span className={`mb-count${errorCount ? ' is-error' : ''}`} data-count={problemCount.length} aria-hidden="true" />}
                </button>
              )}
              {moreItems.length > 0 && <ToolbarMenu className={moreWide ? '' : 'mb-narrow-only'} icon={icon('more')} label={t('More')} items={moreItems} />}
            </div>
            {hasInspector && (
              <button type="button" className={`mb-btn mb-btn-ghost mb-drawer-toggle${drawer === 'inspector' ? ' is-active' : ''}${selection.kind !== 'body' ? ' has-dot' : ''}`} onClick={() => setDrawer(drawer === 'inspector' ? null : 'inspector')} aria-expanded={drawer === 'inspector'} title={t('Settings')} aria-label={t('Settings')}>
                {icon('settings')}
              </button>
            )}
          </div>
        </div>
        )}
        <DndContext accessibility={dragAccessibility} sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragLabel(null)}>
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
              <div className="mb-canvas-wrap" ref={canvasWrapRef}>
                <Canvas />
              </div>
            </EditorContext.Provider>
            {(panel || hasInspector) && (
              <div className={`mb-drawer mb-drawer-end${drawer === 'inspector' ? ' is-open' : ''}`} {...swipe} {...(drawer === 'inspector' ? { role: 'dialog', 'aria-modal': true, 'aria-label': panelTitle, onKeyDown: trapFocus } : {})}>
                <div className="mb-sheet-grip" aria-hidden="true" />
                <div className="mb-drawer-head">
                  <span>{panelTitle}</span>
                  <button type="button" className="mb-icon-btn" onClick={() => setDrawer(null)} aria-label={t('Close')}>{icon('close')}</button>
                </div>
                <div className="mb-panel">
                {panelTabs.length > 1 && (
                  <div className="mb-tabs mb-panel-tabs" role="tablist">
                    {panelTabs.map((tab) => (
                      <button key={tab.id ?? 'settings'} type="button" role="tab" aria-selected={panel === tab.id} className={panel === tab.id ? 'is-active' : ''} onClick={() => setPanel(tab.id)}>
                        {tab.label}
                        {tab.id === 'check' && problemCount.length > 0 && <span className={`mb-count${errorCount ? ' is-error' : ''}`} data-count={problemCount.length} aria-hidden="true" />}
                      </button>
                    ))}
                  </div>
                )}
                {checkOpen ? (
                  <QualityPanel tokenPrefix={tokenPrefix} knownTags={allKnownTags} renderers={renderers} onShowSettings={() => setPanel(null)} onClose={() => { setPanel(null); setDrawer(null); }} />
                ) : panel === 'languages' ? (
                  <TranslationsPanel design={design} change={change} editing={lang} onEdit={setEditLang} readOnly={readOnly} onClose={() => { setPanel(null); setDrawer(null); }} />
                ) : panel === 'data' ? (
                  <DataPanel design={design} change={change} schema={dataSchema} tokenPrefix={tokenPrefix} knownTags={allKnownTags} sample={sample} readOnly={readOnly} onClose={() => { setPanel(null); setDrawer(null); }} />
                ) : (
                  <Inspector />
                )}
                </div>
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
          <DragOverlay dropAnimation={null} modifiers={[chipAtCursor]}>{dragLabel ? <div className="mb-drag-overlay">{dragLabel}</div> : null}</DragOverlay>
        </DndContext>
        {shortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}
      </div>
    </EditorContext.Provider>
    </ConfigContext.Provider>
  );
});
