/**
 * The host app's own storage. mailblock stores nothing: every template,
 * version, component and theme lives here, in a JSON file under .data/.
 * A real app would put the same tables in Postgres, DynamoDB, etc.
 *
 * Server-only. Route handlers in app/api/* are the only callers.
 */
import 'server-only';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EmailDesign } from '@mailblock/core/schema';
import type { ComponentContent, ComponentInfo, ComponentVersion, ThemeInfo, ThemeVersion, VersionInfo } from '@mailblock/core/library';
import type { ThemeContent } from '@mailblock/core/theme';
import { seedInto } from './seed';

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

interface Entry<I, V> {
  info: I;
  versions: V[];
}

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

const DIR = join(process.cwd(), '.data');
const FILE = join(DIR, 'db.json');

function read(): Db {
  if (!existsSync(FILE)) {
    const db: Db = { templates: {}, components: {}, themes: {} };
    seedInto(db);
    write(db);
    return db;
  }
  return JSON.parse(readFileSync(FILE, 'utf8')) as Db;
}

function write(db: Db) {
  mkdirSync(DIR, { recursive: true });
  const tmp = `${FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(db));
  renameSync(tmp, FILE);
}

/** A tiny mutex so two saves in the same process don't both write version N. */
let queue: Promise<unknown> = Promise.resolve();
function tx<T>(fn: (db: Db) => T): Promise<T> {
  const run = queue.then(() => {
    const db = read();
    const out = fn(db);
    write(db);
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}

const now = () => new Date().toISOString();

function versionList<V extends { version: number; createdAt: string; note?: string; createdBy?: string }>(e: Entry<{ tags: Record<string, number>; latestVersion: number }, V>): VersionInfo[] {
  return e.versions
    .map((v) => ({
      version: v.version,
      createdAt: v.createdAt,
      ...(v.note ? { note: v.note } : {}),
      ...(v.createdBy ? { createdBy: v.createdBy } : {}),
      tags: Object.entries(e.info.tags)
        .filter(([, n]) => n === v.version)
        .map(([t]) => t)
        .concat(v.version === e.info.latestVersion ? ['latest'] : []),
    }))
    .reverse();
}

/**
 * Keyset paging, newest first. The cursor is the oldest version number on the
 * previous page; this is what a SQL "WHERE version < $cursor ORDER BY version
 * DESC LIMIT $limit" gives you.
 */
export function pageOf(all: VersionInfo[], cursor: string | null, limit: number) {
  const before = cursor ? Number(cursor) : Infinity;
  const items = all.filter((v) => v.version < before).slice(0, limit);
  const last = items[items.length - 1];
  const more = last && all.some((v) => v.version < last.version);
  return { items, next: more ? String(last.version) : null };
}

function bump<I extends { name: string; description?: string; latestVersion: number; updatedAt?: string }>(e: Entry<I, unknown> | undefined, id: string, info: SaveInfo, make: () => Entry<I, unknown>) {
  if (!e) {
    if (!info.name) throw new HttpError(400, `"${id}" is new; give it a name.`);
    e = make();
  }
  if (info.name) e.info.name = info.name;
  if (info.description !== undefined) e.info.description = info.description;
  e.info.latestVersion += 1;
  e.info.updatedAt = now();
  return e;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ------------------------------------------------------------------ templates

export const templates = {
  async list(): Promise<TemplateInfo[]> {
    return Object.values(read().templates)
      .map((e) => e.info)
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  },
  async get(id: string) {
    return read().templates[id]?.info ?? null;
  },
  async versions(id: string, cursor: string | null, limit: number) {
    const e = read().templates[id];
    if (!e) throw new HttpError(404, `No template "${id}".`);
    return pageOf(versionList(e), cursor, limit);
  },
  async version(id: string, version: number | 'latest') {
    const e = read().templates[id];
    if (!e) return null;
    const n = version === 'latest' ? e.info.latestVersion : version;
    return e.versions[n - 1] ?? null;
  },
  /** Every save is a new, immutable version. `expected` guards against two tabs saving over each other. */
  async save(id: string, design: EmailDesign, info: SaveInfo & { expected?: number; html?: Record<string, string> }) {
    return tx((db) => {
      const cur = db.templates[id];
      if (cur && info.expected !== undefined && cur.info.latestVersion !== info.expected)
        throw new HttpError(409, `Someone saved version ${cur.info.latestVersion} after you opened version ${info.expected}.`);
      const e = bump<TemplateInfo>(cur, id, info, () => ({ info: { id, name: info.name!, latestVersion: 0, tags: {} }, versions: [] }));
      const v: TemplateVersion = {
        templateId: id,
        version: e.info.latestVersion,
        design,
        createdAt: e.info.updatedAt!,
        ...(info.note ? { note: info.note } : {}),
        ...(info.createdBy ? { createdBy: info.createdBy } : {}),
        ...(info.html ? { html: info.html } : {}),
      };
      e.versions.push(v);
      e.info.languages = Object.keys(design.translations ?? {});
      db.templates[id] = e as Entry<TemplateInfo, TemplateVersion>;
      return { version: v.version, createdAt: v.createdAt };
    });
  },
};

// ----------------------------------------------------------------- components

export const components = {
  async list() {
    return Object.values(read().components).map((e) => e.info);
  },
  async get(id: string) {
    return read().components[id]?.info ?? null;
  },
  async versions(id: string) {
    const e = read().components[id];
    return e ? versionList(e) : [];
  },
  async version(id: string, version: number) {
    return read().components[id]?.versions[version - 1] ?? null;
  },
  async save(id: string, content: ComponentContent, info: SaveInfo) {
    return tx((db) => {
      const e = bump<ComponentInfo>(db.components[id], id, info, () => ({ info: { id, name: info.name!, latestVersion: 0, tags: {} }, versions: [] }));
      const v: ComponentVersion = { ...content, componentId: id, version: e.info.latestVersion, createdAt: e.info.updatedAt!, ...(info.note ? { note: info.note } : {}) };
      e.versions.push(v);
      db.components[id] = e as Entry<ComponentInfo, ComponentVersion>;
      return { componentId: id, version: v.version };
    });
  },
  async exists(id: string) {
    return !!read().components[id];
  },
};

// --------------------------------------------------------------------- themes

export const themes = {
  async list() {
    return Object.values(read().themes).map((e) => e.info);
  },
  async get(id: string) {
    return read().themes[id]?.info ?? null;
  },
  async versions(id: string) {
    const e = read().themes[id];
    return e ? versionList(e) : [];
  },
  async version(id: string, version: number) {
    return read().themes[id]?.versions[version - 1] ?? null;
  },
  async save(id: string, theme: ThemeContent, info: SaveInfo) {
    return tx((db) => {
      const e = bump<ThemeInfo>(db.themes[id], id, info, () => ({ info: { id, name: info.name!, latestVersion: 0, tags: {} }, versions: [] }));
      const v: ThemeVersion = { themeId: id, theme, version: e.info.latestVersion, createdAt: e.info.updatedAt! };
      e.versions.push(v);
      db.themes[id] = e as Entry<ThemeInfo, ThemeVersion>;
      return v;
    });
  },
};

/** The read-only catalogs mailblock's server renderer needs, straight off the store (no HTTP). */
export const serverCatalogs = {
  components: { getComponent: components.get, getComponentVersion: components.version },
  themes: { getTheme: themes.get, getThemeVersion: themes.version },
};
