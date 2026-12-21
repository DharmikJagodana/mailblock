/**
 * The host app's own storage logic. mailblock stores nothing: every template,
 * version, component and theme lives here. This file has no Node or browser
 * APIs, so the same code runs on the server (over a JSON file) and in the
 * browser (over IndexedDB or localStorage). Only the DbBackend differs.
 */
import type { EmailDesign } from '@mailblock/core/schema';
import type { ComponentContent, ComponentInfo, ComponentVersion, ThemeInfo, ThemeVersion, VersionInfo } from '@mailblock/core/library';
import type { ThemeContent } from '@mailblock/core/theme';
import { seedInto } from './seed';
import type { Db, DbBackend, Entry, SaveInfo, TemplateInfo, TemplateVersion } from './types';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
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

export type Store = ReturnType<typeof createStore>;

export function createStore(backend: DbBackend) {
  async function read(): Promise<Db> {
    const db = await backend.read();
    if (db) return db;
    const fresh: Db = { templates: {}, components: {}, themes: {} };
    seedInto(fresh);
    await backend.write(fresh);
    return fresh;
  }

  /** Read, change, write, one at a time, so two saves can't both write version N. */
  let queue: Promise<unknown> = Promise.resolve();
  function tx<T>(fn: (db: Db) => T): Promise<T> {
    const once = async () => {
      const db = await read();
      const out = fn(db);
      await backend.write(db);
      return out;
    };
    const run = queue.then(() => (backend.exclusive ? backend.exclusive(once) : once()));
    queue = run.catch(() => undefined);
    return run;
  }

  const templates = {
    async list(): Promise<TemplateInfo[]> {
      return Object.values((await read()).templates)
        .map((e) => e.info)
        .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
    },
    async get(id: string) {
      return (await read()).templates[id]?.info ?? null;
    },
    async versions(id: string, cursor: string | null, limit: number) {
      const e = (await read()).templates[id];
      if (!e) throw new HttpError(404, `No template "${id}".`);
      return pageOf(versionList(e), cursor, limit);
    },
    async version(id: string, version: number | 'latest'): Promise<TemplateVersion | null> {
      const e = (await read()).templates[id];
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

  const components = {
    async list() {
      return Object.values((await read()).components).map((e) => e.info);
    },
    async get(id: string): Promise<ComponentInfo | null> {
      return (await read()).components[id]?.info ?? null;
    },
    async versions(id: string) {
      const e = (await read()).components[id];
      return e ? versionList(e) : [];
    },
    async version(id: string, version: number): Promise<ComponentVersion | null> {
      return (await read()).components[id]?.versions[version - 1] ?? null;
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
      return !!(await read()).components[id];
    },
  };

  const themes = {
    async list() {
      return Object.values((await read()).themes).map((e) => e.info);
    },
    async get(id: string): Promise<ThemeInfo | null> {
      return (await read()).themes[id]?.info ?? null;
    },
    async versions(id: string) {
      const e = (await read()).themes[id];
      return e ? versionList(e) : [];
    },
    async version(id: string, version: number): Promise<ThemeVersion | null> {
      return (await read()).themes[id]?.versions[version - 1] ?? null;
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

  /** The read-only catalogs mailblock's renderer needs, straight off the store (no HTTP). */
  const renderCatalogs = {
    components: { getComponent: components.get, getComponentVersion: components.version },
    themes: { getTheme: themes.get, getThemeVersion: themes.version },
  };

  return { templates, components, themes, renderCatalogs };
}
