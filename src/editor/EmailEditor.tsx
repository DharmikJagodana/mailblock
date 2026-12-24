import type { DataSchema, RenderData } from "../types/data";
import type { DesignChange, EmailDesign, ExportJsonOptions } from "../types/design";
import type { CustomBlockDef, EditorChange, EditorConfig, EditorTokenOverrides, EditorViewport, EmailEditorHandle, EmailEditorProps, FontOption, MergeTag, SavedRow, Selection, ToolbarMenuItem, ToolbarOptions } from "../types/editor";
import type { ComponentCatalog, SaveComponentRequest, ThemeCatalog } from "../types/library";
import type { Issue } from "../types/quality";
import type { RenderOptions, RenderResult } from "../types/render";
import type { ResolvedTheme, ThemeContent } from "../types/theme";
import type { EditorCtx } from '../types/internal';
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent, MouseSensor, TouchSensor, pointerWithin, rectIntersection, useSensor, useSensors, KeyboardSensor, CollisionDetection, Modifier } from '@dnd-kit/core';
import { sampleData as makeSampleData } from '../data/sample';
import { renderEmailLazily as renderEmailInBrowser } from '../render/lazy';
import { cachedComponents, cachedThemes } from '../library/cache';
import { cloneWithNewIds, createBlock, createDesign, createRow } from '../schema/defaults';
import { normalizeDesign } from '../schema/normalize';
import { exportJson } from '../schema/json';
import { diffDesigns } from '../schema/diff';
import { tokensToCssVars } from './design/tokens';
import { ConfigContext, useResolvedConfig } from './config';
import { NumberDraft } from './controls';
import { allBlocks, endOfContent, parentOf, findBlock, findColumn, findRow, groupRows, insertBlock, insertRow, moveBlock, moveRow, removeBlock, removeGroup, removeRow } from '../schema/ops';
import { Canvas } from './Canvas';
import { EditorContext } from './context';
import { QualityPanel } from './QualityPanel';
import { checkDesign } from '../quality/check';
import { copySelection, pasteClipboard } from './clipboard';
import { atBaseSize } from '../schema/baseSize';
import { buildMergeTags } from './dataOptions';
import { useHistory } from './history';
import { Inspector } from './Inspector';
import { BLOCK_META } from './meta';
import { Sidebar } from './Sidebar';
import { applyTheme, designUsesTokens, resolveTheme } from '../theme/apply';
import { useResolvedTheme } from './hooks';
import { ShortcutsDialog } from './Shortcuts';
import { useTypingBar } from './mobile';
import { Dock } from './Dock';
import { TranslationsPanel } from './TranslationsPanel';
import { HistoryPanel } from './VersionHistory';
import { DataPanel } from './DataPanel';
import { defaultLanguage, editInLanguage, listLanguages, localizeDesign } from '../api/translations';
import { ToolbarMenu } from './Menu';
import { languageName } from './langCodes';
import { BlockType, Density, Device, EditorColorScheme, EditorErrorSource, EditorIcon, EditorPanel, IssueLevel, NodeKind, SidebarTab } from '../types/enums';

/** Width below which emails switch to their mobile layout (stacked columns, mobile-only blocks). */
export const MOBILE_BREAKPOINT = 480;
export const MOBILE_WIDTH = 375;

/** Editor widths (its own, not the window's) at which the panel stops pushing the canvas aside, and at which it starts closed. The same numbers are in styles.css. */
const OVERLAY_WIDTH = 960;
/** Up to here the panel is a sheet at the bottom, under a full-width email. */
const SMALL_WIDTH = 720;

export function viewportWidth(viewport: EditorViewport, emailWidth: number): number {
  if (viewport === Device.Mobile) return MOBILE_WIDTH;
  if (viewport === 'desktop') return emailWidth;
  return Math.max(200, Math.min(2000, Math.round(viewport.width)));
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
  const { value, defaultValue, designKey, onChange, onSave, onDirtyChange, onError, dataSchema = null, mergeTags: extraTags, tokenPrefix = 'item', onUploadImage, savedRows = [], onSaveRow, readOnly = false, toolbar = {}, appearance, config, toolbarExtra, viewport: viewportProp, defaultViewport = Device.Desktop, onViewportChange, onHistoryChange, onSelectionChange, className, style, customBlocks: customList, fonts = [], canLock = true, knownTags, components: componentsProp = null, onEditComponent, onSaveComponent, onLanguageChange, onAppearanceChange, defaultComponentVersion = 'latest', defaultThemeVersion = 'latest', versions = null, versionsPageSize = 20, themes: themesProp = null, theme: themeProp = null } = props;
  // The canvas, panels and previews read the same components and themes again and again:
  // ask your catalogs once (versions never change; lists and info are kept for 30 seconds).
  const components = useMemo(() => (componentsProp ? cachedComponents(componentsProp) : null), [componentsProp]);
  const themes = useMemo(() => (themesProp ? cachedThemes(themesProp) : null), [themesProp]);
  const cfg = useResolvedConfig(config);
  const uiLocale = cfg.locale;
  const customBlocks = useMemo(() => Object.fromEntries((customList ?? []).map((d) => [d.kind, d])), [customList]);
  const renderers = useMemo(() => Object.fromEntries((customList ?? []).map((d) => [d.kind, { toHtml: d.toHtml, toMjml: d.toMjml }])), [customList]);
  /** The tool panel shown in the dock (Check, Data...), over its tabs and settings. */
  const [panel, setPanel] = useState<EditorPanel | null>(null);
  /** The language version shown and edited on the canvas; null is the main language. */
  const [editLang, setEditLang] = useState<string | null>(null);
  const checkOpen = panel === EditorPanel.Check;
  const openPanel = useCallback((p: EditorPanel) => {
    setPanel(p);
    setDockOpen(true);
  }, []);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  /** Bumped to move focus into the palette search. */
  const [searchTick, setSearchTick] = useState(0);
  /** Language each pending edit went to, read when onChange is called for it. */
  const langRef = useRef<string | null>(null);
  const changeCb = useRef(onChange);
  changeCb.current = onChange;
  const history = useHistory<EmailDesign>(normalizeDesign(defaultValue ?? value ?? createDesign()).design, (next, previous, source) => {
    const cb = changeCb.current;
    if (!cb) return;
    let changes: DesignChange[] | undefined;
    const change: EditorChange = {
      source,
      language: langRef.current,
      previous,
      get changes() {
        return (changes ??= diffDesigns(previous, next));
      },
    };
    cb(next, change);
  });
  const design = history.value;
  const lang = editLang && design.translations?.[editLang] ? editLang : null;
  langRef.current = lang;
  /** The design as last loaded or saved; anything else is an unsaved change. */
  const [saved, setSaved] = useState<EmailDesign>(design);
  const dirty = design !== saved;
  const dirtyCb = useRef(onDirtyChange);
  dirtyCb.current = onDirtyChange;
  const firstDirty = useRef(true);
  useEffect(() => {
    if (firstDirty.current) {
      firstDirty.current = false;
      return;
    }
    dirtyCb.current?.(dirty);
  }, [dirty]);
  // Tell the app when the canvas switches to another language version, or back to the main one.
  const languageCb = useRef(onLanguageChange);
  languageCb.current = onLanguageChange;
  const firstLang = useRef(true);
  useEffect(() => {
    if (firstLang.current) {
      firstLang.current = false;
      return;
    }
    languageCb.current?.(lang);
  }, [lang]);
  const errorCb = useRef(onError);
  errorCb.current = onError;
  const reportError = useCallback((source: EditorErrorSource, error: unknown) => {
    errorCb.current?.({ source, message: error instanceof Error ? error.message : String(error), error });
  }, []);
  /** What the canvas and inspector show: the design in the chosen language. */
  const shown = useMemo(() => (lang ? localizeDesign(design, lang) : design), [design, lang]);
  const [selection, setSelectionState] = useState<Selection>({ kind: 'body' });
  const selectionCb = useRef(onSelectionChange);
  selectionCb.current = onSelectionChange;
  const selectedRef = useRef<Selection>(selection);
  /** The dock's tab when no block, row or column is selected. */
  const [dockTab, setDockTab] = useState<SidebarTab | 'body'>(() => (cfg.config.sidebar && cfg.config.sidebar.defaultTab) || (cfg.config.sidebar && cfg.config.sidebar.tabs?.[0]) || SidebarTab.Blocks);
  /** Shows the dock's tabs while something stays selected, so new blocks can be added below it. */
  const [browsing, setBrowsing] = useState(false);
  const setSelection = useCallback((s: Selection) => {
    if (s.kind !== NodeKind.Body) setBrowsing(false);
    const now = selectedRef.current;
    if (now.kind === s.kind && (now.kind === NodeKind.Body || now.id === (s as { id?: string }).id)) return;
    selectedRef.current = s;
    setSelectionState(s);
    selectionCb.current?.(s);
  }, []);
  /** The email's own settings: nothing selected, on the Body tab. */
  const showBody = useCallback(() => {
    setSelection({ kind: 'body' });
    setBrowsing(false);
    setDockTab('body');
  }, [setSelection]);
  /** A click on the canvas: its settings take over from an open tool panel. The backdrop deselects, and a second click opens the email's settings. */
  const selectOnCanvas = useCallback((s: Selection) => {
    setPanel(null);
    if (s.kind === NodeKind.Body && selectedRef.current.kind === NodeKind.Body) showBody();
    else setSelection(s);
  }, [setSelection, showBody]);
  const [ownViewport, setOwnViewport] = useState<EditorViewport>(defaultViewport);
  const viewport = viewportProp ?? ownViewport;
  /** Desktop was picked, not just the default: on a phone the canvas then shows the full width and scrolls sideways. */
  const [askedDesktop, setAskedDesktop] = useState(false);
  const setViewport = useCallback((v: EditorViewport) => {
    setAskedDesktop(v === Device.Desktop);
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
  const keepDesktop = viewport === Device.Desktop && askedDesktop && !!room && room < MOBILE_BREAKPOINT;
  const canvasWidth = viewport !== Device.Mobile && !keepDesktop && room && room > 200 && room < wanted ? room : wanted;
  const device: Device = canvasWidth < MOBILE_BREAKPOINT ? Device.Mobile : Device.Desktop;
  const show = (k: keyof ToolbarOptions) => toolbar !== false && toolbar[k] !== false && (k !== EditorPanel.Versions || !!versions);
  const [showData, setShowData] = useState(true);
  /** Editor look: starts from the appearance prop, people can switch it in More. */
  const [look, setLookState] = useState({ theme: appearance?.theme ?? EditorColorScheme.Light, density: appearance?.density ?? Density.Comfortable });
  useEffect(() => setLookState({ theme: appearance?.theme ?? EditorColorScheme.Light, density: appearance?.density ?? Density.Comfortable }), [appearance?.theme, appearance?.density]);
  const setLook = (patch: Partial<typeof look>) => {
    const next = { ...look, ...patch };
    setLookState(next);
    onAppearanceChange?.(next as { theme: string; density: Density });
  };
  const [dragLabel, setDragLabel] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  /** Whether the dock's panel shows next to its rail. Starts closed on small screens, where it takes half the height. */
  const [dockOpen, setDockOpen] = useState(true);
  const [small, setSmall] = useState(false);
  const [formatSlot, setFormatSlot] = useState<HTMLDivElement | null>(null);
  const editorWidth = () => rootRef.current?.offsetWidth ?? Infinity;
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let was: boolean | null = null;
    const measure = () => {
      if (!el.offsetWidth) return;
      const now = el.offsetWidth <= SMALL_WIDTH;
      if (now !== was) {
        setSmall(now);
        setDockOpen(!now);
      }
      was = now;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  /** Polite announcement for screen readers, and an optional visible toast with Undo. */
  const [notice, setNotice] = useState<{ text: string; undo?: boolean; key: number } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const announce = useCallback((text: string, undo = false, ms?: number) => {
    clearTimeout(noticeTimer.current);
    setNotice({ text, undo, key: Date.now() });
    noticeTimer.current = setTimeout(() => setNotice(null), ms ?? (undo ? 6000 : 2500));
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
  /** Set before undo/redo so the change isn't reported as an add or delete. */
  const fromHistory = useRef(false);

  /** Replace the design without undo steps, and count it as saved. */
  const load = useCallback((d: EmailDesign) => {
    const next = normalizeDesign(d).design;
    history.reset(next);
    setSaved(next);
  }, [history]);
  useEffect(() => {
    if (value && value !== design) load(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  // defaultValue is read once; a new designKey (another template, a reload) reads it again.
  const firstKey = useRef(true);
  const defaultRef = useRef(defaultValue);
  defaultRef.current = defaultValue;
  useEffect(() => {
    if (firstKey.current) {
      firstKey.current = false;
      return;
    }
    load(defaultRef.current ?? createDesign());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designKey]);

  const sample = useMemo(() => props.sampleData ?? (dataSchema ? makeSampleData(dataSchema) : null), [props.sampleData, dataSchema]);
  const data = useMemo(() => (showData && sample ? { ...sample, itemPrefixes: sample.itemPrefixes ?? [tokenPrefix] } : null), [showData, sample, tokenPrefix]);
  const mergeTags = useMemo(() => buildMergeTags(dataSchema, extraTags, tokenPrefix), [dataSchema, extraTags, tokenPrefix]);

  const loaded = useResolvedTheme(themeProp ? null : themes, design.theme);
  useEffect(() => {
    if (loaded.error) reportError(EditorErrorSource.Load, loaded.error);
  }, [loaded.error, reportError]);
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
    const linked = (d: EmailDesign) => d.rows.filter((r) => r.component).length;
    // Rows that became a linked component: their blocks now live in the component, nothing was deleted.
    if (linked(design) > linked(prev) && nr <= pr) return;
    if (nr < pr) announce(cfg.t(pr - nr > 1 ? '{n} rows deleted' : 'Row deleted', { n: pr - nr }), true);
    else if (nb < pb) announce(cfg.t('Block deleted'), true);
    else if (nb > pb || nr > pr) {
      const sel = selectionRef.current;
      const id = sel.kind === NodeKind.Block || sel.kind === NodeKind.Row || sel.kind === NodeKind.Group ? sel.id : null;
      const kind = sel.kind === NodeKind.Block ? findBlock(design, sel.id)?.block : null;
      const label = kind ? cfg.t(kind.type === BlockType.Custom ? customBlocks[(kind.props as { kind: string }).kind]?.label ?? 'Block' : BLOCK_META[kind.type]?.label ?? 'Block') : cfg.t('Row');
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

  // Saving: Ctrl/Cmd+S and handle.save() hand the design to onSave.
  const saveCb = useRef(onSave);
  saveCb.current = onSave;
  const designRef = useRef(design);
  designRef.current = design;
  /** Bumped after each save, so the History panel lists the new version. */
  const [versionsKey, setVersionsKey] = useState(0);
  // One save at a time: save() while a save is running returns that save's result instead of
  // calling onSave again (two quick Ctrl+S presses used to store the email twice).
  const saving = useRef<Promise<boolean> | null>(null);
  const save = useCallback((): Promise<boolean> => {
    const cb = saveCb.current;
    if (!cb) return Promise.resolve(false);
    if (saving.current) return saving.current;
    const d = designRef.current;
    const run = (async () => {
      try {
        const r = await cb(d);
        if (r && typeof r === 'object' && r.ok === false) {
          // Refused by the app, with a reason to show (e.g. someone else saved first).
          announceRef.current(r.message, false, 8000);
          return false;
        }
        const ok = r !== false;
        if (ok) {
          setSaved(d);
          setVersionsKey((k) => k + 1);
        }
        return ok;
      } catch (e) {
        reportError(EditorErrorSource.Save, e);
        announceRef.current(cfgRef.current.t('Couldn’t save the email.'));
        return false;
      } finally {
        saving.current = null;
      }
    })();
    saving.current = run;
    return run;
  }, [reportError]);

  /** An older version back as one undoable edit; the email counts as unsaved until it is saved. */
  const restoreDesign = useCallback((d: EmailDesign) => {
    if (readOnly) return;
    const next = normalizeDesign(d).design;
    history.set(() => next);
  }, [history, readOnly]);

  useImperativeHandle(ref, () => ({
    getDesign: () => design,
    setDesign: load,
    restore: restoreDesign,
    save,
    isDirty: () => designRef.current !== saved,
    markSaved: (d) => setSaved(d ?? designRef.current),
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
    select: (x) => (x.kind === NodeKind.Body ? showBody() : setSelection(x)),
    openCheck: () => openPanel(EditorPanel.Check),
    closeCheck: () => setPanel((p) => (p === EditorPanel.Check ? null : p)),
    openShortcuts: () => setShortcutsOpen(true),
    openLanguages: () => openPanel(EditorPanel.Languages),
    closeLanguages: () => setPanel((p) => (p === EditorPanel.Languages ? null : p)),
    getLanguage: () => lang,
    setLanguage: (l) => setEditLang(l && l !== defaultLanguage(design) ? l : null),
    openData: () => openPanel(EditorPanel.Data),
    openVersions: () => openPanel(EditorPanel.Versions),
    closeVersions: () => setPanel((p) => (p === EditorPanel.Versions ? null : p)),
    closeData: () => setPanel((p) => (p === EditorPanel.Data ? null : p)),
  }), [design, lang, history, renderWith, viewport, setViewport, selection, setSelection, showBody, openPanel, load, save, saved, restoreDesign]);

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

  // Where a click-to-add block goes: after the selected block, into the selected column, into an empty column
  // of the selected row (or of the only row), or a new row.
  const target = (): { columnId: string; index: number } | null => {
    if (selection.kind === NodeKind.Block) {
      const loc = findBlock(design, selection.id);
      if (loc) return { columnId: loc.column.id, index: loc.blockIndex + 1 };
    }
    if (selection.kind === NodeKind.Column) {
      const c = findColumn(design, selection.id);
      if (c) return { columnId: selection.id, index: c.column.blocks.length };
    }
    const row = selection.kind === NodeKind.Row ? findRow(design, selection.id)?.row : design.rows.length === 1 ? design.rows[0] : null;
    const empty = row && !row.component && !isLocked(row.id) ? row.columns.find((c) => !c.blocks.length && !isLocked(c.id)) : null;
    if (empty) return { columnId: empty.id, index: 0 };
    return null;
  };
  const rowIndexAfterSelection = () => {
    if (selection.kind === NodeKind.Row) return (findRow(design, selection.id)?.index ?? design.rows.length - 1) + 1;
    if (selection.kind === NodeKind.Block) {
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
    } else block = atBaseSize(createBlock(type as BlockType), design.body.fontSize);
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

  /** Set while a drag from the palette has closed the panel, to open it again after the drop. */
  const reopenDock = useRef(false);
  const afterDrag = () => {
    if (reopenDock.current) setDockOpen(true);
    reopenDock.current = false;
  };
  const onDragStart = (e: DragStartEvent) => {
    const id = String(e.active.id);
    // Where the panel covers the canvas, it makes room for the drop.
    if (id.startsWith('palette-') && dockOpen && editorWidth() <= OVERLAY_WIDTH) {
      reopenDock.current = !small;
      setDockOpen(false);
    }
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

  // Ctrl/Cmd+S. Listens in the capture phase so it works while typing too, like Save does
  // everywhere else: text fields stop their keys from bubbling up to the window.
  useEffect(() => {
    const onSaveKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 's' || !saveCb.current) return;
      const el = e.target as HTMLElement;
      const inEditor = !!rootRef.current?.contains(el) || ((el === document.body || el === document.documentElement) && engaged.current);
      if (!inEditor) return;
      e.preventDefault();
      void save();
    };
    window.addEventListener('keydown', onSaveKey, true);
    return () => window.removeEventListener('keydown', onSaveKey, true);
  }, [save]);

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
        if (selection.kind !== NodeKind.Block && selection.kind !== NodeKind.Row) return;
        e.preventDefault();
        if (k === 'c' || k === 'x') copySelection(design, selection, k === 'x' && !isLocked(selection.id));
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
        if (isLocked(selection.kind === NodeKind.Body ? '' : selection.id)) return;
        if (selection.kind === NodeKind.Row) {
          const i = design.rows.findIndex((r) => r.id === selection.id);
          if (i >= 0) update((d) => moveRow(d, selection.id, dir === 1 ? i + 2 : Math.max(0, i - 1)));
        } else if (selection.kind === NodeKind.Block) {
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
        if (selection.kind !== NodeKind.Body && isLocked(selection.id)) return;
        if (selection.kind === NodeKind.Block) {
          update((d) => removeBlock(d, selection.id));
          setSelection({ kind: 'body' });
        } else if (selection.kind === NodeKind.Row) {
          update((d) => removeRow(d, selection.id));
          setSelection({ kind: 'body' });
        } else if (selection.kind === NodeKind.Group) {
          update((d) => removeGroup(d, selection.id));
          setSelection({ kind: 'body' });
        }
      } else if (e.key === '?' && !typing && !mod) {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (e.key === '/' && !typing && !mod && !readOnly && config?.sidebar !== false) {
        e.preventDefault();
        setPanel(null);
        setDockTab(SidebarTab.Blocks);
        setBrowsing(true);
        setDockOpen(true);
        setSearchTick((n) => n + 1);
      } else if (e.key === 'Escape' && !typing) setSelection(parentOf(design, selection));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [config, history, undo, redo, selection, update, readOnly, design, isLocked, components, onEditComponent, save]);

  const allKnownTags = useMemo(() => [...(knownTags ?? []), ...(extraTags ?? []).map((x) => x.value)], [knownTags, extraTags]);
  // A quick check (no rendering) for the count on the Check button.
  const allIssues = useMemo(() => (show(EditorPanel.Check) || show('problems') ? checkDesign(view, { schema: dataSchema, tokenPrefix, knownTags: allKnownTags }) : []), [view, dataSchema, tokenPrefix, allKnownTags, toolbar]);
  const problemCount = useMemo(() => allIssues.filter((i) => i.level !== IssueLevel.Info), [allIssues]);
  const errorCount = problemCount.filter((i) => i.level === IssueLevel.Error).length;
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
    if (openIssue && (selection.kind === NodeKind.Body || selection.id !== openIssue)) setOpenIssue(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection]);
  const nextProblem = () => {
    const ids = [...issuesByNode.keys()];
    if (!ids.length) return togglePanel(EditorPanel.Check);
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
    defaultComponentVersion,
    defaultThemeVersion,
    themes,
    theme,
    view,
    issues: show('problems') ? issuesByNode : undefined,
    openIssue,
    setOpenIssue,
    reportError,
  };

  const { t, icon } = cfg;
  const typingBar = useTypingBar(rootRef, SMALL_WIDTH);
  const slots = config?.slots ?? {};
  const togglePanel = (p: EditorPanel) => {
    if (panel === p && dockOpen) setPanel(null);
    else openPanel(p);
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
    { label: langSummaries.length > 1 ? t('Manage languages…') : t('Add a language…'), icon: icon(EditorIcon.Globe), onSelect: () => openPanel(EditorPanel.Languages) },
  ];
  // The More menu: the editor's own settings; on narrow screens also the tools that don't fit the bar.
  const narrow = 'mb-narrow-only';
  const moreItems: ToolbarMenuItem[] = [
    ...(show('sampleData') && sample ? [{ kind: 'check' as const, label: t('Sample data'), icon: icon(EditorIcon.SampleData), checked: showData, onChange: setShowData, className: narrow }] : []),
    ...(show(EditorPanel.Languages) ? [{ label: lang ? `${t('Languages')} (${lang})` : t('Languages'), icon: icon(EditorIcon.Globe), onSelect: () => togglePanel(EditorPanel.Languages), className: narrow }] : []),
    ...(show(EditorPanel.Data) ? [{ label: t('Data this email needs'), icon: icon(EditorIcon.DataContract), onSelect: () => togglePanel(EditorPanel.Data), className: narrow }] : []),
    ...(show(EditorPanel.Versions) ? [{ label: t('Version history'), icon: icon(EditorIcon.History), onSelect: () => togglePanel(EditorPanel.Versions), className: narrow }] : []),
    ...(show('appearance')
      ? [
          { kind: 'heading' as const, label: t('Editor appearance') },
          ...(['light', 'dark', 'system'] as const).map((v) => ({ kind: 'radio' as const, label: t(v === EditorColorScheme.Light ? 'Light' : v === 'dark' ? 'Dark' : 'System'), checked: look.theme === v, onSelect: () => setLook({ theme: v }) })),
          { kind: 'check' as const, label: t('Compact'), checked: look.density === Density.Compact, onChange: (c: boolean) => setLook({ density: c ? Density.Compact : Density.Comfortable }) },
          { kind: 'separator' as const },
        ]
      : []),
    ...(show('shortcuts') ? [{ label: t('Keyboard shortcuts'), icon: icon(EditorIcon.Keyboard), hint: '?', onSelect: () => setShortcutsOpen(true) }] : []),
  ];
  while (moreItems.length && (moreItems[moreItems.length - 1] as { kind?: string }).kind === 'separator') moreItems.pop();
  /** The More button shows on wide screens only when it holds something there. */
  const moreWide = moreItems.some((i) => !('className' in i && i.className === narrow) && (i as { kind?: string }).kind !== 'separator' && (i as { kind?: string }).kind !== 'heading');
  const hasSidebar = !readOnly && config?.sidebar !== false;
  const hasInspector = !readOnly && config?.inspector !== false;
  const sidebarTabs = (config?.sidebar && config.sidebar.tabs) || [SidebarTab.Blocks, SidebarTab.Rows, SidebarTab.Layers];
  const dockTabs: (SidebarTab | 'body')[] = [...(hasSidebar ? sidebarTabs : []), ...(hasInspector ? ['body' as const] : [])];
  const currentTab = dockTabs.includes(dockTab) ? dockTab : dockTabs[0];
  /** Settings of the selected block, row or column fill the whole dock, rail included. */
  const showsNode = !panel && hasInspector && selection.kind !== NodeKind.Body && (!browsing || !hasSidebar);
  const closePanel = () => setPanel(null);
  const canPick = hasSidebar && sidebarTabs.includes(SidebarTab.Blocks);
  const openPicker = () => {
    setPanel(null);
    setDockTab(SidebarTab.Blocks);
    setBrowsing(true);
    setDockOpen(true);
  };
  // The sheet takes the lower half of a small screen: keep the selected block in the half that is left.
  useEffect(() => {
    if (!small || !dockOpen || selection.kind === NodeKind.Body) return;
    const id = requestAnimationFrame(() => canvasWrapRef.current?.querySelector('.mb-block.is-selected, .mb-row.is-selected, .mb-column.is-selected')?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(id);
  }, [small, dockOpen, selection]);
  /** After a click adds something: on a small screen the panel gets out of the way, so the result shows. */
  const added = () => {
    if (small) setDockOpen(false);
  };
  const deviceShown = typeof viewport === 'object' ? null : room && room < MOBILE_BREAKPOINT ? device : viewport;
  const tokenStyle = useMemo(() => (appearance?.tokens ? (tokensToCssVars(appearance.tokens) as React.CSSProperties) : null), [appearance?.tokens]);

  return (
    <ConfigContext.Provider value={cfg}>
    <EditorContext.Provider value={ctx}>
      <div
        ref={rootRef}
        className={`mb-editor${small ? ' is-small' : ''}${typingBar ? ' is-typing' : ''}${className ? ` ${className}` : ''}`}
        dir={cfg.dir}
        lang={cfg.locale}
        data-mb-theme={look.theme}
        data-mb-density={look.density}
        style={{ ...tokenStyle, ...style, ...(typingBar ? ({ '--mb-keyboard-offset': `${typingBar.bottom}px` } as React.CSSProperties) : {}) }}
      >
        <DndContext accessibility={dragAccessibility} sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={(e) => { onDragEnd(e); afterDrag(); }} onDragCancel={() => { setDragLabel(null); afterDrag(); }}>
        <div className="mb-main">
        <div className="mb-stage">
        {toolbar !== false && (
        <div className="mb-topbar-wrap">
        <div className={`mb-topbar${lang ? ' is-translating' : ''}`}>
          <div className="mb-topbar-group mb-topbar-start">
            {slots.toolbarStart}
            {show('history') && (
              <>
                <button type="button" className="mb-btn mb-btn-ghost" onClick={undo} disabled={!history.canUndo} title={t('Undo (Ctrl+Z)')} aria-label={t('Undo')}>{icon(EditorIcon.Undo)}</button>
                <button type="button" className="mb-btn mb-btn-ghost" onClick={redo} disabled={!history.canRedo} title={t('Redo (Ctrl+Shift+Z)')} aria-label={t('Redo')}>{icon(EditorIcon.Redo)}</button>
              </>
            )}
            {toolbarExtra && <div className="mb-topbar-extra">{toolbarExtra}</div>}
          </div>
          {show('viewport') && (
            <div className="mb-topbar-group mb-topbar-center">
              <div className="mb-segmented" role="group" aria-label={t('Viewport')}>
                <button type="button" className={deviceShown === Device.Desktop ? 'is-active' : ''} aria-pressed={deviceShown === Device.Desktop} onClick={() => setViewport(Device.Desktop)} title={t('Desktop')} aria-label={t('Desktop')}>{icon('desktop')}</button>
                <button type="button" className={deviceShown === Device.Mobile ? 'is-active' : ''} aria-pressed={deviceShown === Device.Mobile} onClick={() => setViewport(Device.Mobile)} title={t('Mobile')} aria-label={t('Mobile')}>{icon('mobile')}</button>
                <button type="button" className={`mb-viewport-custom${typeof viewport === 'object' ? ' is-active' : ''}`} aria-pressed={typeof viewport === 'object'} onClick={() => setViewport({ width: typeof viewport === "object" ? viewport.width : wanted })} title={t('Custom width')} aria-label={t('Custom')}>{icon(EditorIcon.CustomWidth)}</button>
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
                {icon(EditorIcon.SampleData)}
              </button>
            )}
            {show(EditorPanel.Languages) && (
              <ToolbarMenu
                className="mb-lang-menu"
                icon={<>{icon(EditorIcon.Globe)}<span className="mb-lang-current">{lang ? languageName(lang, design.translations?.[lang]?.name, uiLocale) : languageName(mainLang, undefined, uiLocale)}</span><span className="mb-lang-code-short">{(lang ?? mainLang).toUpperCase()}</span>{icon(EditorIcon.ChevronDown)}</>}
                label={`${(lang ?? mainLang).toUpperCase()} ${lang ? languageName(lang, design.translations?.[lang]?.name, uiLocale) : languageName(mainLang, undefined, uiLocale)}, ${t('language shown on the canvas')}`}
                active={panel === EditorPanel.Languages || !!lang}
                items={languageItems}
              />
            )}
            {lang && (
              <button type="button" className="mb-btn mb-btn-primary mb-lang-back" onClick={() => setEditLang(null)} title={t('Show the main language again')} aria-label={t('Back to {name}', { name: languageName(mainLang, undefined, uiLocale) })}>
                <span className="mb-lang-back-icon" aria-hidden="true">{icon(EditorIcon.Close)}</span>
                <span className="mb-lang-back-label">{t('Back to {name}', { name: languageName(mainLang, undefined, uiLocale) })}</span>
              </button>
            )}
            <span className="mb-topbar-sep" aria-hidden="true" />
            <div className="mb-tools">
              {show(EditorPanel.Versions) && (
                <button type="button" className={`mb-btn mb-btn-ghost mb-wide-only${panel === EditorPanel.Versions ? ' is-active' : ''}`} onClick={() => togglePanel(EditorPanel.Versions)} title={t('Version history')} aria-label={t('Version history')} aria-pressed={panel === EditorPanel.Versions}>
                  {icon(EditorIcon.History)}
                  <span className="mb-tool-label">{t('History')}</span>
                </button>
              )}
              {show(EditorPanel.Data) && (
                <button type="button" className={`mb-btn mb-btn-ghost mb-wide-only${panel === EditorPanel.Data ? ' is-active' : ''}`} onClick={() => togglePanel(EditorPanel.Data)} title={t('Data this email needs')} aria-label={t('Data this email needs')} aria-pressed={panel === EditorPanel.Data}>
                  {icon(EditorIcon.DataContract)}
                  <span className="mb-tool-label">{t('Data')}</span>
                </button>
              )}
              {show(EditorPanel.Check) && (
                <button type="button" className={`mb-btn mb-btn-ghost${checkOpen ? ' is-active' : ''}`} onClick={() => togglePanel(EditorPanel.Check)} title={t('Accessibility and quality check')} aria-label={problemCount.length ? `${t('Check')}: ${t(problemCount.length === 1 ? '1 problem' : '{n} problems', { n: problemCount.length })}` : t('Check')} aria-pressed={checkOpen}>
                  {icon(EditorIcon.Check)}
                  <span className="mb-tool-label">{t('Check')}</span>
                  {problemCount.length > 0 && <span className={`mb-count${errorCount ? ' is-error' : ''}`} data-count={problemCount.length} aria-hidden="true" />}
                </button>
              )}
              {moreItems.length > 0 && <ToolbarMenu className={moreWide ? '' : 'mb-narrow-only'} icon={icon(EditorIcon.More)} label={t('More')} items={moreItems} />}
            </div>
          </div>
        </div>
        </div>
        )}
            <EditorContext.Provider value={{ ...ctx, design: view, select: selectOnCanvas, openSettings: hasInspector && !small ? () => { setPanel(null); setBrowsing(false); setDockOpen(true); } : undefined, openPicker: canPick && !small ? openPicker : undefined, formatSlot: small ? formatSlot : null }}>
              <div className="mb-canvas-wrap" ref={canvasWrapRef}>
                <Canvas />
              </div>
            </EditorContext.Provider>
            {small && <div className="mb-format-slot" ref={setFormatSlot} />}
            {notice?.undo && (
              <div className="mb-toast" key={notice.key}>
                <span>{notice.text}</span>
                <button type="button" className="mb-toast-action" onClick={() => { undo(); setNotice(null); }}>{t('Undo')}</button>
              </div>
            )}
            <div className="mb-sr-only" role="status" aria-live="polite">{notice?.text ?? ''}</div>
          </div>
          {(dockTabs.length > 0 || panel) && (
            <Dock
              small={small}
              onDeselect={() => { setSelection({ kind: 'body' }); setDockOpen(false); }}
              onAdd={canPick ? openPicker : undefined}
              tabs={dockTabs}
              tab={panel || showsNode ? null : currentTab}
              view={panel ?? (showsNode ? `node:${selection.kind}` : 'tabs')}
              wide={showsNode}
              open={dockOpen}
              onOpenChange={setDockOpen}
              onEscape={() => {
                if (!small) return false;
                setDockOpen(false);
                return true;
              }}
              hasHidden={selection.kind !== NodeKind.Body && hasInspector}
              onTab={(x) => {
                setPanel(null);
                setDockOpen(true);
                if (x === 'body') showBody();
                else {
                  setDockTab(x);
                  setBrowsing(true);
                }
              }}
            >
              {hasSidebar && (
                <Sidebar
                  tab={currentTab === 'body' ? null : currentTab}
                  hidden={!!panel || showsNode || currentTab === 'body'}
                  searchTick={searchTick}
                  onAddBlock={(x) => { addBlock(x); added(); }}
                  onAddRow={(c) => { addRow(c); added(); }}
                  onAddSaved={(id) => { addSaved(id); added(); }}
                  onAddGroup={() => { addGroup(); added(); }}
                />
              )}
              {checkOpen ? (
                <QualityPanel tokenPrefix={tokenPrefix} knownTags={allKnownTags} renderers={renderers} onShowSettings={() => { closePanel(); if (selectedRef.current.kind === NodeKind.Body) showBody(); else setBrowsing(false); }} onClose={closePanel} />
              ) : panel === EditorPanel.Languages ? (
                <TranslationsPanel design={design} change={change} editing={lang} onEdit={setEditLang} readOnly={readOnly} onClose={closePanel} />
              ) : panel === 'versions' && versions ? (
                <HistoryPanel
                  source={versions}
                  reloadKey={versionsKey}
                  pageSize={versionsPageSize}
                  language={lang}
                  canRestore={!readOnly}
                  render={renderWith}
                  onRestore={(_v, d) => restoreDesign(d)}
                  onClose={closePanel}
                />
              ) : panel === 'data' ? (
                <DataPanel design={design} change={change} schema={dataSchema} tokenPrefix={tokenPrefix} knownTags={allKnownTags} sample={sample} readOnly={readOnly} onClose={closePanel} />
              ) : showsNode || currentTab === 'body' ? (
                <Inspector />
              ) : null}
            </Dock>
          )}
            {typingBar && (
              <div className="mb-typing-bar" style={{ bottom: typingBar.bottom }}>
                <button type="button" className="mb-btn mb-btn-primary" onMouseDown={(e) => e.preventDefault()} onClick={typingBar.done}>{t('Done')}</button>
              </div>
            )}
          </div>
          <DragOverlay dropAnimation={null} modifiers={[chipAtCursor]}>{dragLabel ? <div className="mb-drag-overlay">{dragLabel}</div> : null}</DragOverlay>
        </DndContext>
        {shortcutsOpen && <ShortcutsDialog canSave={!!onSave} onClose={() => setShortcutsOpen(false)} />}
      </div>
    </EditorContext.Provider>
    </ConfigContext.Provider>
  );
});
