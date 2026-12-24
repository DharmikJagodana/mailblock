/** Types used inside mailblock only. Not exported from any package entry point. */

import type * as React from 'react';
import type { Text } from './text';
import type { BlockGroup, BlockType, ChangeSource, ClientId, Device, Direction, EditorErrorSource, PreviewScheme, TemplateLanguage, NodeKind, SidebarTab } from './enums';
import type { ComponentCatalog, ComponentSource, SaveComponentRequest, ThemeCatalog, ThemeSource } from './library';
import type { CustomBlockDef, EditorConfig, FieldOptions, FontOption, IconName, MergeTag, SavedRow, Selection, Translate, VersionSource } from './editor';
import type { DataSchema, RenderData, Scope } from './data';
import type { Block, BodyProps, Column, EmailDesign, Row, RowGroup, VersionSpec } from './design';
import type { Issue, IssueFix } from './quality';
import type { ResolvedTheme } from './theme';
import type { CompatIssue } from './compat';
import type { CustomBlockRenderer, RenderOptions, RenderResult, ToMjmlOptions } from './render';
import type { LinkRewriter, LinkOptions, FillTagsOptions } from './send';

export interface EditorCtx {
  /** True inside a linked component's preview (not editable, not focusable). */
  linked?: boolean;
  design: EmailDesign;
  /** Apply a change; mergeKey groups rapid edits into one undo step. */
  update: (fn: (d: EmailDesign) => EmailDesign, mergeKey?: string) => void;
  selection: Selection;
  select: (s: Selection) => void;
  /** Open the selected node's settings (on the canvas only; the panel can be folded away). */
  openSettings?: () => void;
  /** Bring back the block picker with this block still selected, so the next block lands below it. */
  openPicker?: () => void;
  /** Small screens: where the text formatting bar goes, instead of floating over the block. */
  formatSlot?: HTMLElement | null;
  /** 'mobile' when the canvas is narrower than the email's mobile breakpoint (480px). */
  device: Device;
  /** Canvas width in px for the current viewport. */
  canvasWidth: number;
  schema: DataSchema | null;
  /** Prefix for item merge tags ("item"). */
  tokenPrefix: string;
  data: RenderData | null;
  mergeTags: MergeTag[];
  uploadImage?: (file: File) => Promise<string>;
  savedRows: SavedRow[];
  onSaveRow?: (row: SavedRow) => void;
  readOnly: boolean;
  customBlocks: Record<string, CustomBlockDef>;
  /** May lock and unlock rows and blocks. Without it, locked content is read-only. */
  canLock: boolean;
  fonts: FontOption[];
  /** True when the node (or the row around it) is locked for this user. */
  isLocked: (id: string) => boolean;
  /** Central component library (your catalog, read only). Null when linked components aren't used. */
  components: ComponentCatalog | null;
  /** Open a component for editing in your app. */
  onEditComponent?: (componentId: string, version: number) => void;
  /** Save rows as a component in your app. */
  onSaveComponent?: (request: SaveComponentRequest) => Promise<{ componentId: string; version: number }>;
  /** Version spec for new component and theme links (EmailEditorProps.defaultComponentVersion / defaultThemeVersion). */
  defaultComponentVersion: VersionSpec;
  defaultThemeVersion: VersionSpec;
  /** Your theme catalog (read only). Null when themes aren't used. */
  themes: ThemeCatalog | null;
  /** The theme in use (loaded from design.theme, or given as a prop), ready to apply. */
  theme: ResolvedTheme | null;
  /** The design with the theme applied: what the canvas draws. Same ids as `design`. */
  view: EmailDesign;
  /** Problems by row or block id, for the markers on the canvas. */
  issues?: Map<string, Issue[]>;
  /** The marker whose details are open. */
  openIssue?: string | null;
  setOpenIssue?: (id: string | null) => void;
  /** Pass a caught error to the host's onError. The caller still shows its own message. */
  reportError?: (source: EditorErrorSource, error: unknown) => void;
}

/** Told about each change to a history: the new value, the one before it, and what caused it. */
export type HistoryListener<T> = (value: T, previous: T, source: ChangeSource) => void;

export interface History<T> {
  value: T;
  /** Replace the value. `mergeKey` groups rapid edits (typing) into one undo step. */
  set: (next: T | ((prev: T) => T), mergeKey?: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  reset: (value: T) => void;
}

export interface PathOption {
  value: string;
  label: string;
  type?: string;
}

export interface ResolvedConfig {
  t: Translate;
  icon: (name: IconName) => React.ReactNode;
  config: EditorConfig;
  /** Interface locale and direction. */
  locale: string;
  dir: Direction;
}

/** The options of the field being rendered, with its English label. */
export interface ResolvedField extends FieldOptions {
  name: string;
}

/** Lets the sections of a settings panel show one at a time, picked from the strip on small screens. */
export interface SectionStrip {
  /** The one section to show, or null when all of them show. */
  only: string | null;
  register: (title: string, el: HTMLElement) => () => void;
}

export interface DockProps {
  /** Small screens: the rail lies along the bottom, and the panel is a sheet above it. */
  small: boolean;
  /** Small screens, with a block selected: go back to the tabs, or to the block picker to add below it. */
  onDeselect: () => void;
  onAdd?: () => void;
  /** Tabs on the rail, in order. The rail shows when there is more than one. */
  tabs: (SidebarTab | 'body')[];
  /** The tab whose content shows, or null while settings or a tool panel take its place. */
  tab: SidebarTab | 'body' | null;
  /** Names what the panel shows; focus is kept inside when it changes. */
  view: string;
  /** Cover the rail too (settings of a selected block). */
  wide: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Escape inside the panel. Returns true when it was handled. */
  onEscape: () => boolean;
  /** A selected block's settings are waiting behind the closed panel. */
  hasHidden: boolean;
  onTab: (tab: SidebarTab | 'body') => void;
  children: React.ReactNode;
}

export interface SidebarProps {
  /** The tab to show; null when the dock shows none of these. */
  tab: SidebarTab | null;
  hidden?: boolean;
  onAddBlock: (type: BlockType | `custom:${string}`) => void;
  onAddRow: (cells: number[]) => void;
  onAddSaved: (id: string) => void;
  onAddGroup: () => void;
  /** Bumped by the editor ("/" key) to focus the block search. */
  searchTick?: number;
}

export interface TemplateState {
  lang: TemplateLanguage;
  /** Loop variable names, outermost first; [0] is the email's own item. */
  vars: string[];
  prefixes: string[];
  globals: string[];
  warnings: string[];
}

/** Internal HTML helpers shared by the send utilities. Not exported from the package. */

export interface Token {
  start: number;
  end: number;
  text: string;
  /** Tag name as written; absent for comments and declarations. */
  name?: string;
  closing?: boolean;
  attrs?: string;
  comment?: boolean;
}

export type PreviewProps = {
  /** Your component store, for designs with linked components (inside the editor it uses the editor's). */
  components?: ComponentSource | null;
  design: EmailDesign;
  /** The theme to render with (already loaded). */
  theme?: ResolvedTheme | null;
  /** Where themes are loaded from, for designs that point at one. */
  themes?: ThemeSource | null;
  data?: RenderData | null;
  tokenPrefix?: string;
  customBlocks?: Record<string, CustomBlockRenderer>;
  onClose: () => void;
  /** The language version to show first (a key of design.translations); the reader can switch. Default: the main language. */
  language?: string | null;
  /**
   * Interface language and wording, as for the editor. Outside an editor the
   * preview follows the browser's language by default; inside one it uses the editor's.
   */
  config?: EditorConfig;
  /** How it opens: desktop or phone width. Default: desktop. */
  device?: Device;
  /** How it opens: light, the email's own dark colours, or colours inverted by the mail app. Default: light. */
  colorScheme?: PreviewScheme;
};

export type HistoryPanelProps = {
  source: VersionSource;
  /** The current email, to compare versions with. Inside the editor it uses the editor's. */
  design?: EmailDesign;
  /** Called when someone clicks a change, with the row or block it is about. */
  onSelect?: (selection: Selection) => void;
  /** May restore over locked content. Default true outside the editor. */
  canLock?: boolean;
  /** Change it to load the list again. */
  reloadKey?: number;
  /** How many versions to ask the source for at a time. Default 20. */
  pageSize?: number;
  /** Show side-by-side comparisons in this language version (e.g. the one on the canvas). */
  language?: string | null;
  /** False in read-only editors. */
  canRestore?: boolean;
  onClose: () => void;
  onRestore: (version: number, design: EmailDesign) => void;
  render: (design: EmailDesign, opts?: RenderOptions) => Promise<RenderResult>;
  /**
   * Interface language and wording, as for the editor. Outside an editor the
   * panel follows the browser's language by default; inside one it uses the editor's.
   */
  config?: EditorConfig;
};

export interface RichTextProps {
  html: string;
  onChange: (html: string) => void;
  style?: React.CSSProperties;
  tag?: Extract<keyof React.JSX.IntrinsicElements, 'div' | 'h1' | 'h2' | 'h3' | 'h4'>;
  /** Headings are one line: no lists. */
  inline?: boolean;
}

export type SidebarEntry = { key: string; id: string; icon: React.ReactNode; label: string; group: BlockGroup; add: () => void };

export type BodyColourKey = keyof Pick<BodyProps, 'backgroundColor' | 'contentBackgroundColor' | 'textColor' | 'linkColor'>;

export type ThemeTargetNode = { kind: typeof NodeKind.Row; node: Row } | { kind: typeof NodeKind.Column; node: Column } | { kind: typeof NodeKind.Group; node: RowGroup } | { kind: typeof NodeKind.Block; node: Block };

export interface CompatRule {
  feature: string;
  level: CompatIssue['level'];
  clients: ClientId[];
  message: string;
  find: (html: string, design?: EmailDesign) => number;
}

export type Rgba = [number, number, number, number];

export type FoundIssue = Omit<Issue, 'message' | 'text' | 'fix'> & { text: Text; fix?: Omit<IssueFix, 'label' | 'labelText'> & { label: Text } };

export interface LocaleTagParts {
  tag: string;
  language: string;
  script: string;
  /** The region as written (not guessed): "BR" in pt-BR, "" in pt. */
  region: string;
}

export type ThemeTarget =
  | { kind: typeof NodeKind.Row; ri: number }
  | { kind: typeof NodeKind.Column; ri: number; ci: number }
  | { kind: typeof NodeKind.Block; ri: number; ci: number; bi: number }
  | { kind: typeof NodeKind.Group; id: string };

export interface RenderContext {
  design: EmailDesign;
  body: BodyProps;
  scope: Scope | null;
  opts: ToMjmlOptions;
  warnings: string[];
  /** Inner width in px of the column being rendered (for Outlook's fixed-size VML buttons). */
  colPx?: number;
}

/** A place in the design: plain English for APIs, and a template the editor translates. */
export type TextSource = { s: string; t: Text };

export type JsonObjectSchema = { type: 'object'; properties: Record<string, any>; required: string[] };

export interface LinkWalk {
  fn: LinkRewriter;
  opts: LinkOptions;
  index: number;
}

export interface TagFill {
  data: Record<string, unknown>;
  opts: FillTagsOptions;
}

export interface ReplacedTag {
  value: string;
  noTrack: boolean;
}

/** One remembered catalog read. */
export interface CacheEntry {
  at: number;
  value: Promise<unknown>;
}
