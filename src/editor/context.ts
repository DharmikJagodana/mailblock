import type { Issue } from '../quality/check';
import { createContext, useContext } from 'react';
import type { DataSchema, RenderData } from '../data/types';
import type { EmailDesign, RepeatSpec } from '../schema/types';
import type { CustomBlockContext } from '../render/toMjml';
import type { ComponentCatalog, SaveComponentRequest, ThemeCatalog } from '../library/types';
import type { ResolvedTheme } from '../theme/types';

export type Selection =
  | { kind: 'body' }
  | { kind: 'row'; id: string }
  | { kind: 'group'; id: string }
  | { kind: 'column'; id: string }
  | { kind: 'block'; id: string };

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
  kind: 'text' | 'textarea' | 'number' | 'color' | 'image' | 'url' | 'select' | 'toggle';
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
  group?: 'content' | 'data';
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

export interface EditorCtx {
  /** True inside a linked component's preview (not editable, not focusable). */
  linked?: boolean;
  design: EmailDesign;
  /** Apply a change; mergeKey groups rapid edits into one undo step. */
  update: (fn: (d: EmailDesign) => EmailDesign, mergeKey?: string) => void;
  selection: Selection;
  select: (s: Selection) => void;
  /** 'mobile' when the canvas is narrower than the email's mobile breakpoint (480px). */
  device: 'desktop' | 'mobile';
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
  /** The subject line when your app passes one (the editor never stores it). */
  subject?: { value: string; onChange?: (subject: string) => void };
}

export const EditorContext = createContext<EditorCtx | null>(null);

export function useEditor(): EditorCtx {
  const ctx = useContext(EditorContext);
  if (!ctx) throw new Error('useEditor must be used inside <EmailEditor>');
  return ctx;
}

/** Repeat specs that wrap the current canvas node (group, repeated row), outermost first. */
export const WithinContext = createContext<RepeatSpec[]>([]);
export const useWithin = () => useContext(WithinContext);
