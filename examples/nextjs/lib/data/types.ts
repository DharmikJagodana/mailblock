import type { EmailDesign } from '@mailblock/core/schema';
import type { ComponentInfo, ComponentVersion, ThemeInfo, ThemeVersion } from '@mailblock/core/library';

export interface TemplateInfo {
  id: string;
  name: string;
  description?: string;
  latestVersion: number;
  tags: Record<string, number>;
  updatedAt?: string;
  /** Languages the latest version has, besides the main one. Kept here so the list page needn't load designs. */
  languages?: string[];
}

export interface TemplateVersion {
  templateId: string;
  version: number;
  design: EmailDesign;
  createdAt: string;
  note?: string;
  createdBy?: string;
  /** HTML rendered on save, per language, so the send path never needs the editor. */
  html?: Record<string, string>;
}

export interface Entry<I, V> {
  info: I;
  versions: V[];
}

/** Everything the host keeps: three tables, each an info row plus its immutable versions. */
export interface Db {
  templates: Record<string, Entry<TemplateInfo, TemplateVersion>>;
  components: Record<string, Entry<ComponentInfo, ComponentVersion>>;
  themes: Record<string, Entry<ThemeInfo, ThemeVersion>>;
}

export interface SaveInfo {
  name?: string;
  description?: string;
  note?: string;
  createdBy?: string;
}

/**
 * Where the Db lives. The server keeps it in a JSON file, the browser in
 * IndexedDB or localStorage. A real app would use tables in Postgres etc.
 * and query them directly instead of loading everything.
 */
export interface DbBackend {
  /** The stored Db, or null on first run (the store then seeds it). */
  read(): Promise<Db | null>;
  write(db: Db): Promise<void>;
  /** Runs fn with no other write in between, across tabs or processes where the backend can. */
  exclusive?<T>(fn: () => Promise<T>): Promise<T>;
}
