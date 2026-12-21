/** Components the host app keeps, and how linked rows resolve to them. */

import type { MissingComponentPolicy } from './enums';
import type { Row, RowGroup, VersionSpec } from './design';
import type { ThemeContent } from './theme';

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
  /**
   * Words, links and images in other languages, by language code and content
   * key ("<blockId>.html"), e.g. { de: { "b_x1.html": "<p>Hallo</p>" } }.
   * Filled from the template's language versions when rows become a component,
   * and used when an email is shown or rendered in that language.
   */
  translations?: Record<string, Record<string, unknown>>;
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

/**
 * Read access to your components. Your app implements this over its own
 * database or API; mailblock never stores or saves anything. Versions are
 * immutable: a change is a new version, which your app creates.
 */
export interface ComponentCatalog {
  listComponents(): Promise<ComponentInfo[]>;
  getComponent(id: string): Promise<ComponentInfo | null>;
  listComponentVersions(id: string): Promise<VersionInfo[]>;
  getComponentVersion(id: string, version: number): Promise<ComponentVersion | null>;
}

/**
 * What the editor hands your app when someone saves rows as a central
 * component. Your app stores it and says which component and version it became.
 */
export interface SaveComponentRequest {
  /** The component to add a version to; absent for a new component. */
  componentId?: string;
  /** Name for a new component. */
  name?: string;
  /** What changed, for the version list. */
  note?: string;
  content: ComponentContent;
}

/** The part of a ComponentCatalog that rendering needs. */
export type ComponentSource = Pick<ComponentCatalog, 'getComponent' | 'getComponentVersion'>;

/** A theme's versions. Same shape as components. */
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

/** Read access to your themes. Same rules as ComponentCatalog. */
export interface ThemeCatalog {
  listThemes(): Promise<ThemeInfo[]>;
  getTheme(id: string): Promise<ThemeInfo | null>;
  listThemeVersions(id: string): Promise<VersionInfo[]>;
  getThemeVersion(id: string, version: number): Promise<ThemeVersion | null>;
}

/** The part of a ThemeCatalog that rendering needs. */
export type ThemeSource = Pick<ThemeCatalog, 'getTheme' | 'getThemeVersion'>;

export interface ResolvedUse {
  /** The linked row in the template. */
  rowId: string;
  componentId: string;
  /** What the template asked for ("latest", "stable", 3...). */
  requested: VersionSpec;
  /** The version number that was used. */
  version: number;
}

export interface ResolveOptions {
  /** Language to show components in (their own translations). Default: the design's body.lang, which localizeDesign sets. */
  language?: string | null;
  /** What to do when a component or version can't be found. Default "error". */
  onMissing?: MissingComponentPolicy;
  /** Linked components inside components are resolved up to this depth. Default 5. */
  maxDepth?: number;
}

export interface ComponentUse {
  rowId: string;
  componentId: string;
  version: VersionSpec;
  overrides: Record<string, unknown>;
}

/** A catalog that remembers what it read (cachedComponents, cachedThemes). `clear()` forgets everything, `clear(id)` one component or theme. */
export type Cached<C> = C & { clear(id?: string): void };
