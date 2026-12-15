import type { EmailDesign, Row, RowGroup, VersionSpec } from '../schema/types';
import type { ThemeContent } from '../theme/types';

export type { VersionSpec };

/**
 * A value a template may change in a component, e.g. the headline text or
 * the hero image. Points at one prop of one block inside the component.
 */
export interface Slot {
  id: string;
  label: string;
  blockId: string;
  /** Prop of that block, e.g. "html", "src", "href", "text", "buttonColor". */
  prop: string;
}

/** What a component version holds: rows (with any repeating groups among them) and its slots. */
export interface ComponentContent {
  rows: Row[];
  groups?: Record<string, RowGroup>;
  slots: Slot[];
}

/** Tags point names at version numbers, e.g. { stable: 2, "black-friday": 4 }. "latest" is always the newest. */
export type Tags = Record<string, number>;

export interface ComponentInfo {
  id: string;
  name: string;
  description?: string;
  latestVersion: number;
  tags: Tags;
  updatedAt?: string;
}

export interface VersionInfo {
  version: number;
  createdAt: string;
  note?: string;
  createdBy?: string;
  /** Tags that point at this version. */
  tags: string[];
}

export interface ComponentVersion extends ComponentContent {
  componentId: string;
  version: number;
  createdAt: string;
  note?: string;
  createdBy?: string;
}

export interface TemplateInfo {
  id: string;
  name: string;
  description?: string;
  latestVersion: number;
  tags: Tags;
  updatedAt?: string;
}

export interface TemplateVersion {
  templateId: string;
  version: number;
  design: EmailDesign;
  createdAt: string;
  note?: string;
  createdBy?: string;
}

export interface SaveInfo {
  /** Set or change the display name (required the first time). */
  name?: string;
  description?: string;
  note?: string;
  createdBy?: string;
}

/**
 * Where components live. Your app implements this over its own database or
 * API; mailblocks never stores anything itself. Versions are immutable: a
 * change is a new version.
 */
export interface ComponentStore {
  listComponents(): Promise<ComponentInfo[]>;
  getComponent(id: string): Promise<ComponentInfo | null>;
  listComponentVersions(id: string): Promise<VersionInfo[]>;
  getComponentVersion(id: string, version: number): Promise<ComponentVersion | null>;
  /** Store a new version (latestVersion + 1), creating the component on first save. */
  createComponentVersion(id: string, content: ComponentContent, info: SaveInfo): Promise<ComponentVersion>;
  /** Point a tag at a version, or remove it with null. */
  setComponentTag(id: string, tag: string, version: number | null): Promise<void>;
}

/** Where templates live. Same rules as ComponentStore. */
export interface TemplateStore {
  listTemplates(): Promise<TemplateInfo[]>;
  getTemplate(id: string): Promise<TemplateInfo | null>;
  listTemplateVersions(id: string): Promise<VersionInfo[]>;
  getTemplateVersion(id: string, version: number): Promise<TemplateVersion | null>;
  createTemplateVersion(id: string, design: EmailDesign, info: SaveInfo): Promise<TemplateVersion>;
  setTemplateTag(id: string, tag: string, version: number | null): Promise<void>;
}

/** The part of a ComponentStore that rendering needs. */
export type ComponentSource = Pick<ComponentStore, 'getComponent' | 'getComponentVersion'>;

/** A theme's stored versions. Same shape as components and templates. */
export interface ThemeInfo {
  id: string;
  name: string;
  description?: string;
  latestVersion: number;
  tags: Tags;
  updatedAt?: string;
}

export interface ThemeVersion {
  themeId: string;
  version: number;
  theme: ThemeContent;
  createdAt: string;
  note?: string;
  createdBy?: string;
}

/** Where themes live. Same rules as ComponentStore: your database, immutable versions, tags. */
export interface ThemeStore {
  listThemes(): Promise<ThemeInfo[]>;
  getTheme(id: string): Promise<ThemeInfo | null>;
  listThemeVersions(id: string): Promise<VersionInfo[]>;
  getThemeVersion(id: string, version: number): Promise<ThemeVersion | null>;
  createThemeVersion(id: string, theme: ThemeContent, info: SaveInfo): Promise<ThemeVersion>;
  setThemeTag(id: string, tag: string, version: number | null): Promise<void>;
}

/** The part of a ThemeStore that rendering needs. */
export type ThemeSource = Pick<ThemeStore, 'getTheme' | 'getThemeVersion'>;
