/** The React editor: props, callbacks, handle, config and the shapes it shares with the host. */

import type * as React from 'react';
import type { BlockGroup, BlockType, ChangeSource, CustomFieldKind, Density, Device, Direction, EditorColorScheme, EditorErrorSource, EditorIcon, SidebarTab, NodeKind } from './enums';
import type { ComponentCatalog, SaveComponentRequest, ThemeCatalog, VersionInfo } from './library';
import type { CustomBlockContext, RenderOptions, RenderResult } from './render';
import type { DataSchema, RenderData } from './data';
import type { DesignChange, EmailDesign, ExportJsonOptions, Row, VersionSpec } from './design';
import type { Issue } from './quality';
import type { ResolvedTheme, ThemeContent } from './theme';

export type IconName =
  EditorIcon | BlockType;

export interface EditorSlots {
  /** Above or below the left sidebar's tabs and content. */
  sidebarTop?: React.ReactNode;
  sidebarBottom?: React.ReactNode;
  /** Above or below the inspector's sections. */
  inspectorTop?: React.ReactNode;
  inspectorBottom?: React.ReactNode;
  /** Left side of the top bar, before undo and redo. */
  toolbarStart?: React.ReactNode;
  /** Shown on an empty canvas instead of the default hint. */
  emptyCanvas?: React.ReactNode;
}

export interface EditorConfig {
  /**
   * Language of the editor's own interface, a BCP 47 tag ("ar-AE", "de",
   * "fr-CA"). Picks the built-in translation (falling back from region to
   * language to English), the reading direction and how dates and numbers
   * in panels are written. Default (or "auto"): the browser's language, the
   * first of navigator.languages the editor has a translation for, else
   * English. Pass "en" to always show English.
   */
  locale?: string;
  /** Reading direction of the interface. Default: the locale's own (Arabic, Hebrew, Persian and Urdu read right to left). */
  dir?: Direction;
  /** More translations, by locale: { "pt-BR": { Undo: "Desfazer", ... } }. Keys are the English text (see EDITOR_MESSAGES). */
  locales?: Record<string, Record<string, string>>;
  /** Single strings that win over every translation, keyed by the English text. */
  messages?: Record<string, string>;
  /** Or translate on the fly (return undefined to keep the English). */
  translate?: (text: string) => string | undefined;
  /** Replace any icon with your own (an SVG component, an icon font glyph, a string). */
  icons?: Partial<Record<IconName, React.ReactNode>>;
  /**
   * Which blocks the palette offers, in order. Built-in types by name, your own as
   * "custom:<kind>". Default: all of them. Blocks already in a design still render.
   */
  blocks?: (BlockType | `custom:${string}`)[];
  /** The panel's Content, Rows and Layers tabs: false hides them; tabs picks and orders them. */
  sidebar?: false | { tabs?: SidebarTab[]; defaultTab?: SidebarTab };
  /**
   * The settings (the Body tab, and the panel for a selected block): false hides them. hiddenSections hides sections by their English
   * title; fields sets how each field looks, by its English label (see FieldOptions):
   * `{ Subject: { maxChars: 50 }, Preheader: { hidden: true } }`.
   */
  inspector?: false | { hiddenSections?: string[]; fields?: Record<string, FieldOptions> };
  /** Your own UI in fixed places. */
  slots?: EditorSlots;
  /**
   * Layouts an empty email offers to start from. Default: Announcement,
   * Newsletter and (with a data schema) Item update. false shows only the
   * drag hint. slots.emptyCanvas replaces the whole screen.
   */
  starters?: StarterTemplate[] | false;
}

export type Translate = (text: string, vars?: Record<string, string | number>) => string;
export type Selection =
  | { kind: typeof NodeKind.Body }
  | { kind: typeof NodeKind.Row; id: string }
  | { kind: typeof NodeKind.Group; id: string }
  | { kind: typeof NodeKind.Column; id: string }
  | { kind: typeof NodeKind.Block; id: string };

export interface MergeTag {
  /** Token without braces, e.g. "item.name". */
  value: string;
  label: string;
  group?: string;
  /** Field type ("date", "number"...), so the tag can offer matching formats. */
  type?: string;
}

export interface SavedRow {
  id: string;
  name: string;
  row: EmailDesign['rows'][number];
}

/** A field in a custom block's settings panel. */
export interface CustomField {
  key: string;
  label: string;
  kind: CustomFieldKind;
  options?: { value: string; label: string }[];
  hint?: string;
}

/** A block type the host app adds through the plugin API. */
export interface CustomBlockDef {
  /** Unique id stored in the design, e.g. "product-card". */
  kind: string;
  label: string;
  icon?: string;
  /** Palette group. Default "content". */
  group?: BlockGroup;
  defaults: Record<string, unknown>;
  fields: CustomField[];
  /** Email HTML for the values (put inside an mj-text). Also used for the canvas. */
  toHtml: (values: Record<string, any>, ctx: CustomBlockContext) => string;
  /** Raw MJML instead of HTML, for full control. The canvas still uses toHtml. */
  toMjml?: (values: Record<string, any>, ctx: CustomBlockContext) => string;
}

export interface FontOption {
  label: string;
  /** CSS font stack, e.g. "Inter, Arial, sans-serif". */
  value: string;
  /** Stylesheet URL for web fonts. */
  url?: string;
}

/** What onChange says about a change. */
export interface EditorChange {
  /** An edit, an undo or a redo. */
  source: ChangeSource;
  /** The language version the edit went to; null is the main language. */
  language: string | null;
  /** The design before the change. */
  previous: EmailDesign;
  /**
   * What changed, worked out from `previous` and the new design the first
   * time you read it (the same list the History panel shows).
   */
  readonly changes: DesignChange[];
}

/** An error the editor caught, reported through onError. */
export interface EditorError {
  /** Which part of the editor it came from. */
  source: EditorErrorSource;
  /** A short, readable message. */
  message: string;
  /** What was thrown or rejected. */
  error: unknown;
}

/**
 * What onSave may return. Return false, or a promise of false, when the save
 * failed: the email then stays marked as having unsaved changes.
 */
export type SaveResult = void | boolean | SaveRefused | Promise<void | boolean | SaveRefused>;

/**
 * What onSave returns when your app refused the save for a reason the person
 * should read, e.g. someone else saved first. The editor shows the message and
 * keeps the email unsaved; onError is not called (nothing went wrong).
 */
export interface SaveRefused {
  ok: false;
  message: string;
}

export interface EmailEditorProps {
  /**
   * The design to start with. Read once: later changes to it are ignored, so
   * refetching or re-rendering your page never resets the email or its undo
   * history. Change `designKey` to load it again (e.g. another template).
   */
  defaultValue?: EmailDesign | null;
  /** Change it (a template id, a version) to load `defaultValue` again, clearing undo history. */
  designKey?: string | number;
  /**
   * @deprecated Use `defaultValue` (and `designKey`). Any new object here
   * replaces the design and clears undo history, which a refetch triggers easily.
   */
  value?: EmailDesign | null;
  /** Called after every edit, undo and redo, with what caused it and what changed. */
  onChange?: (design: EmailDesign, change: EditorChange) => void;
  /**
   * Called when someone presses Ctrl+S (Cmd+S on a Mac) in the editor, or your
   * app calls `save()` on the handle. Store the design; once it returns (or its
   * promise resolves) with anything but false, the email counts as saved.
   */
  onSave?: (design: EmailDesign) => SaveResult;
  /** Called when the email gets unsaved changes, and again when they are saved or undone. */
  onDirtyChange?: (dirty: boolean) => void;
  /**
   * Called when something the editor does for your app fails: an upload, a
   * save, loading a component, rendering a preview. The editor still shows its
   * own message; use this to log it or show your own.
   */
  onError?: (error: EditorError) => void;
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
  /**
   * The version new component links ask for: "latest" (default), or a tag
   * such as "stable" so templates only move when your team moves the tag.
   * Components without that tag are linked at "latest".
   */
  defaultComponentVersion?: VersionSpec;
  /** The same for themes picked in Email settings. */
  defaultThemeVersion?: VersionSpec;
  /** Called when the user clicks "Edit component" on a linked row. */
  onEditComponent?: (componentId: string, version: number) => void;
  /**
   * Called when the user saves rows as a central component. Store it in your
   * system and return the component id and the version it became. Without
   * it, "Save as central component" is hidden.
   */
  onSaveComponent?: (request: SaveComponentRequest) => Promise<{ componentId: string; version: number }>;
  /**
   * Your saved versions of this email. The editor then shows a History panel:
   * versions a page at a time, what changed, any two compared side by side,
   * and Restore (an undoable, unsaved edit). It reloads after each save.
   */
  versions?: VersionSource | null;
  /** How many versions History asks for at a time. Default 20. */
  versionsPageSize?: number;
  /**
   * Called when the canvas switches to another language version (its code), or
   * back to the main language (null). Edits to words, links and images go to it.
   */
  onLanguageChange?: (language: string | null) => void;
  /** Called when someone switches Light/Dark/System or density in the More menu, so your app can remember it. */
  onAppearanceChange?: (appearance: { theme: string; density: Density }) => void;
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
  theme?: EditorColorScheme | (string & {});
  /** Token values to change, e.g. { color: { accent: '#e11d48' }, radius: { md: '2px' } }. */
  tokens?: EditorTokenOverrides;
  /** 'compact' gives smaller controls and narrower panels. */
  density?: Density;
}

/** 'desktop' is the email's own width, 'mobile' is 375px, or give any width in px. */
export type EditorViewport = Device | { width: number };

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
  /** The History button, shown when you pass `versions`. */
  versions?: boolean;
}

export interface EmailEditorHandle {
  /** The current design object. */
  getDesign: () => EmailDesign;
  /** Replace the design (clears undo history). Use it to open another email; the result counts as saved. */
  setDesign: (design: EmailDesign) => void;
  /**
   * Bring back an older version as an edit: it can be undone, and the email
   * counts as unsaved until onSave stores it. Use it from HistoryPanel's onRestore.
   */
  restore: (design: EmailDesign) => void;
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
  /** Call onSave with the current design, as Ctrl+S does. Resolves true when it saved. */
  save: () => Promise<boolean>;
  /** Has the email changed since it was loaded or last saved? */
  isDirty: () => boolean;
  /**
   * Count the email as saved, e.g. after your app saved it some other way.
   * Pass the design you stored if the user may have edited it since.
   */
  markSaved: (design?: EmailDesign) => void;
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
  /** The History panel (when `versions` is passed). */
  openVersions: () => void;
  closeVersions: () => void;
  closeData: () => void;
}

/**
 * How one inspector field looks and behaves. Fields are named by their English
 * label, the same name `hiddenSections` and `data-mb-field` use.
 *
 * Set your own through `config.inspector.fields`; anything you leave out keeps
 * the built-in default from {@link DEFAULT_FIELDS}.
 */
export interface FieldOptions {
  /** Hide the field. */
  hidden?: boolean;
  /** Show another label (English, translated like the rest of the editor). */
  label?: string;
  /** Replace the hint under the field, or false for none. */
  hint?: string | false;
  /**
   * Lines a one-line text field shows before it scrolls. Above 1 the text wraps
   * instead of scrolling sideways; the value stays on one line.
   */
  rows?: number;
  /** Offer a large editor for the field (the expand button, or Ctrl/Cmd+Shift+E). */
  expandable?: boolean;
  /** A recommended length: the field counts characters and warns past it. */
  maxChars?: number;
  /** What the large editor shows next to the field. 'inbox' previews subject and preheader as an inbox list. */
  preview?: 'inbox';
}

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | null;
  /** Load again, e.g. after saving a new version. */
  reload: () => void;
}

export type EditorMessages = Record<string, string>;

export type ToolbarMenuItem =
  | { kind?: 'action'; label: string; icon?: React.ReactNode; hint?: string; onSelect: () => void; disabled?: boolean; className?: string }
  | { kind: 'check'; label: string; icon?: React.ReactNode; checked: boolean; onChange: (checked: boolean) => void; className?: string }
  | { kind: 'radio'; label: string; hint?: string; checked: boolean; onSelect: () => void; className?: string }
  | { kind: 'separator'; className?: string }
  | { kind: 'heading'; label: string; className?: string };

export interface ShortcutGroup {
  title: string;
  items: { keys: string[][]; label: string }[];
}

export interface StarterTemplate {
  id: string;
  /** English name; translated through the editor's messages. */
  name: string;
  description?: string;
  icon?: React.ReactNode;
  /** The rows to begin with. Called each time, so ids stay unique. */
  rows: (ctx: { schema: DataSchema | null; tokenPrefix: string }) => Row[];
  /** Only offer it when there's a data schema (data-driven starters). */
  needsData?: boolean;
}

/** What the History panel asks for: a page of versions, newest first. */
export interface VersionPageRequest {
  /** The `next` cursor of the page before; absent for the first page. */
  cursor?: string;
  /** How many versions to return at most (the panel's pageSize). */
  limit: number;
}

/** One page of versions. */
export interface VersionPage {
  /** Newest first. */
  items: VersionInfo[];
  /** Pass back as `cursor` for the next, older page; absent or null on the last page. */
  next?: string | null;
}

/**
 * Where the History panel reads versions from. Your app keeps the versions;
 * the panel only reads them.
 */
export interface VersionSource {
  /**
   * Versions. Return a page ({ items, next }) to load them a page at a time,
   * newest first; "Load older versions" asks for the next page. Or return
   * every version as an array, in any order, and ignore the request.
   */
  list(page: VersionPageRequest): Promise<VersionInfo[] | VersionPage>;
  /** The design saved as that version. */
  get(version: number): Promise<EmailDesign | null>;
}


export interface EditorColorTokens {
  /** Workspace behind the canvas. */
  bg: string;
  /** Panels: top bar, sidebar, inspector, modals. */
  surface: string;
  /** Inputs, cards, buttons. */
  surfaceRaised: string;
  /** Wells: segmented controls, table headers, number steppers. */
  surfaceSunken: string;
  /** Hover background for rows, list items and ghost buttons. */
  surfaceHover: string;
  border: string;
  borderStrong: string;
  /** Edge of inputs, selects and toggles: at least 3:1 against the surface (WCAG 1.4.11). */
  borderInput: string;
  text: string;
  textMuted: string;
  /** Labels in forms. */
  textLabel: string;
  /** Placeholders and empty hints. */
  textSubtle: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  /** Accent used as text or icon colour on surfaces (links, active tabs). */
  accentText: string;
  /** Text and icons on accent, data, danger and inverse backgrounds. */
  onAccent: string;
  /** Hover tint on accent-coloured toolbars. */
  onAccentHover: string;
  /** Focus ring. */
  focus: string;
  /** Data-bound blocks, repeating groups, merge tags. */
  data: string;
  dataSoft: string;
  /** Data colour used as text on surfaces and dataSoft. */
  dataText: string;
  danger: string;
  dangerSoft: string;
  dangerText: string;
  warning: string;
  warningSoft: string;
  warningText: string;
  /** Linked central components. */
  component: string;
  componentSoft: string;
  componentText: string;
  /** Canvas outlines. */
  outlineHover: string;
  outlineColumn: string;
  outlineColumnSelected: string;
  outlineBody: string;
  /** Dark floating toolbars (rich text). */
  inverse: string;
  /** Neutral badges on the canvas. */
  badge: string;
  /** Modal backdrop. */
  overlay: string;
  /** Tile pattern behind transparent images. */
  checker: string;
}

export interface EditorTokens {
  color: EditorColorTokens;
  font: {
    family: string;
    mono: string;
    /** 10px badges, 11px hints, 12px controls, 13px base, 14px headings, 16px titles. */
    size: { xs: string; sm: string; md: string; base: string; lg: string; xl: string };
    weight: { regular: number; medium: number; semibold: number; bold: number };
    lineHeight: string;
  };
  radius: { xs: string; sm: string; md: string; lg: string; xl: string; full: string };
  /** 4px grid. */
  space: { 1: string; 2: string; 3: string; 4: string; 5: string; 6: string; 8: string; 10: string };
  /** sm: controls; md: floating toolbars; lg: menus and drawers; xl: modals. */
  shadow: { sm: string; md: string; lg: string; xl: string };
  layout: {
    /** @deprecated No longer used: the editor has one panel, `inspectorWidth` wide. */
    sidebarWidth: string;
    /** Width of the side panel, without its rail of tabs. */
    inspectorWidth: string;
    /** Width of the rail of tabs at the panel's edge. */
    railWidth: string;
    topbarHeight: string;
    /** @deprecated No longer used: the panel keeps `inspectorWidth` on narrow screens. */
    drawerWidth: string;
  };
  control: { height: string; paddingX: string; paddingY: string };
  motion: { fast: string; base: string; slow: string };
}

/** Deep partial, for themes that only change a few tokens. */
export type EditorTokenOverrides = {
  [K in keyof EditorTokens]?: Partial<{ [P in keyof EditorTokens[K]]: EditorTokens[K][P] extends object ? Partial<EditorTokens[K][P]> : EditorTokens[K][P] }>;
};
