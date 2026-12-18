/**
 * The template, component and theme stores mailblocks asks for, written over
 * SQLite. This is the same code you would write over Postgres or your API:
 * versions never change, a save adds the next version, and tags point at one.
 */
import type {
  ComponentContent,
  ComponentStore,
  ComponentVersion,
  SaveInfo,
  TemplateInfo,
  TemplateStore,
  TemplateVersion,
  ThemeStore,
  ThemeVersion,
  VersionInfo,
} from '../../examples/hostStore';
import type { EmailDesign } from '../../src/schema/types';
import type { ThemeContent } from '../../src/theme/types';
import type { LocalDb } from './db';

type Kind = 'template' | 'component' | 'theme';

interface ItemRow {
  id: string;
  name: string;
  description: string | null;
  latest_version: number;
  updated_at: string;
}

interface VersionRow {
  version: number;
  content: string;
  created_at: string;
  note: string | null;
  created_by: string | null;
}

export type Library = TemplateStore & ComponentStore & ThemeStore & ReturnType<typeof extras>;

export function sqliteLibrary(db: LocalDb, now: () => string = () => new Date().toISOString()): Library {
  const tagsOf = (kind: Kind, id: string): Record<string, number> =>
    Object.fromEntries(db.all<{ tag: string; version: number }>('SELECT tag, version FROM tags WHERE kind = ? AND item_id = ?', [kind, id]).map((r) => [r.tag, r.version]));

  const info = (kind: Kind, r: ItemRow) => ({
    id: r.id,
    name: r.name,
    ...(r.description ? { description: r.description } : {}),
    latestVersion: r.latest_version,
    tags: tagsOf(kind, r.id),
    updatedAt: r.updated_at,
  });

  const list = (kind: Kind) => db.all<ItemRow>('SELECT * FROM items WHERE kind = ? ORDER BY updated_at DESC', [kind]).map((r) => info(kind, r));
  const get = (kind: Kind, id: string) => {
    const r = db.one<ItemRow>('SELECT * FROM items WHERE kind = ? AND id = ?', [kind, id]);
    return r ? info(kind, r) : null;
  };

  const versions = (kind: Kind, id: string): VersionInfo[] => {
    const item = db.one<ItemRow>('SELECT * FROM items WHERE kind = ? AND id = ?', [kind, id]);
    if (!item) return [];
    const tags = tagsOf(kind, id);
    return db
      .all<VersionRow>('SELECT version, created_at, note, created_by FROM versions WHERE kind = ? AND item_id = ? ORDER BY version DESC', [kind, id])
      .map((v) => ({
        version: v.version,
        createdAt: v.created_at,
        ...(v.note ? { note: v.note } : {}),
        ...(v.created_by ? { createdBy: v.created_by } : {}),
        tags: Object.entries(tags)
          .filter(([, n]) => n === v.version)
          .map(([t]) => t)
          .concat(v.version === item.latest_version ? ['latest'] : []),
      }));
  };

  const version = (kind: Kind, id: string, n: number) => db.one<VersionRow>('SELECT * FROM versions WHERE kind = ? AND item_id = ? AND version = ?', [kind, id, n]);

  const save = (kind: Kind, id: string, content: unknown, s: SaveInfo) =>
    db.transaction(() => {
      const item = db.one<ItemRow>('SELECT * FROM items WHERE kind = ? AND id = ?', [kind, id]);
      if (!item && !s.name) throw new Error(`"${id}" is new; give it a name.`);
      const at = now();
      const next = (item?.latest_version ?? 0) + 1;
      if (item) db.run('UPDATE items SET latest_version = ?, updated_at = ?, name = COALESCE(?, name), description = COALESCE(?, description) WHERE kind = ? AND id = ?', [next, at, s.name ?? null, s.description ?? null, kind, id]);
      else db.run('INSERT INTO items (kind, id, name, description, latest_version, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [kind, id, s.name!, s.description ?? null, next, at]);
      db.run('INSERT INTO versions (kind, item_id, version, content, created_at, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)', [kind, id, next, JSON.stringify(content), at, s.note ?? null, s.createdBy ?? null]);
      return { version: next, createdAt: at, ...(s.note ? { note: s.note } : {}), ...(s.createdBy ? { createdBy: s.createdBy } : {}) };
    });

  const setTag = (kind: Kind, id: string, tag: string, v: number | null) => {
    if (!get(kind, id)) throw new Error(`No "${id}".`);
    if (v === null) db.run('DELETE FROM tags WHERE kind = ? AND item_id = ? AND tag = ?', [kind, id, tag]);
    else db.run('INSERT OR REPLACE INTO tags (kind, item_id, tag, version) VALUES (?, ?, ?, ?)', [kind, id, tag, v]);
  };

  const meta = (v: VersionRow) => ({ version: v.version, createdAt: v.created_at, ...(v.note ? { note: v.note } : {}), ...(v.created_by ? { createdBy: v.created_by } : {}) });

  const stores: TemplateStore & ComponentStore & ThemeStore = {
    async listTemplates() {
      return list('template');
    },
    async getTemplate(id) {
      return get('template', id);
    },
    async listTemplateVersions(id) {
      return versions('template', id);
    },
    async getTemplateVersion(id, n) {
      const v = version('template', id, n);
      return v ? { templateId: id, design: JSON.parse(v.content) as EmailDesign, ...meta(v) } : null;
    },
    async createTemplateVersion(id, design, s) {
      return { templateId: id, design, ...save('template', id, design, s) } as TemplateVersion;
    },
    async setTemplateTag(id, tag, v) {
      setTag('template', id, tag, v);
    },
    async listComponents() {
      return list('component');
    },
    async getComponent(id) {
      return get('component', id);
    },
    async listComponentVersions(id) {
      return versions('component', id);
    },
    async getComponentVersion(id, n) {
      const v = version('component', id, n);
      return v ? ({ componentId: id, ...(JSON.parse(v.content) as ComponentContent), ...meta(v) } as ComponentVersion) : null;
    },
    async createComponentVersion(id, content, s) {
      return { componentId: id, ...content, ...save('component', id, content, s) } as ComponentVersion;
    },
    async setComponentTag(id, tag, v) {
      setTag('component', id, tag, v);
    },
    async listThemes() {
      return list('theme');
    },
    async getTheme(id) {
      return get('theme', id);
    },
    async listThemeVersions(id) {
      return versions('theme', id);
    },
    async getThemeVersion(id, n) {
      const v = version('theme', id, n);
      return v ? ({ themeId: id, theme: JSON.parse(v.content) as ThemeContent, ...meta(v) } as ThemeVersion) : null;
    },
    async createThemeVersion(id, theme, s) {
      return { themeId: id, theme, ...save('theme', id, theme, s) } as ThemeVersion;
    },
    async setThemeTag(id, tag, v) {
      setTag('theme', id, tag, v);
    },
  };
  return { ...stores, ...extras(db, now) };
}

/** What the demo app needs on top of the stores: drafts, renames, deletes and thumbnails. */
function extras(db: LocalDb, now: () => string) {
  return {
    /** Resolves once every change so far is written to the browser's storage. */
    flush: () => db.flush(),
    /** The design being edited, saved on every change (versions are saved on purpose). */
    getDraft(id: string): EmailDesign | null {
      const r = db.one<{ design: string }>('SELECT design FROM drafts WHERE template_id = ?', [id]);
      return r ? (JSON.parse(r.design) as EmailDesign) : null;
    },
    saveDraft(id: string, design: EmailDesign) {
      const at = now();
      db.transaction(() => {
        db.run('INSERT OR REPLACE INTO drafts (template_id, design, updated_at) VALUES (?, ?, ?)', [id, JSON.stringify(design), at]);
        db.run("UPDATE items SET updated_at = ? WHERE kind = 'template' AND id = ?", [at, id]);
        db.run('DELETE FROM thumbnails WHERE template_id = ?', [id]);
      });
    },
    hasUnsavedChanges(id: string): boolean {
      const d = db.one<{ design: string }>('SELECT design FROM drafts WHERE template_id = ?', [id]);
      if (!d) return false;
      const v = db.one<{ content: string }>("SELECT v.content FROM versions v JOIN items i ON i.kind = v.kind AND i.id = v.item_id AND i.latest_version = v.version WHERE i.kind = 'template' AND i.id = ?", [id]);
      return !v || v.content !== d.design;
    },
    renameTemplate(id: string, name: string, description?: string) {
      db.run("UPDATE items SET name = ?, description = COALESCE(?, description) WHERE kind = 'template' AND id = ?", [name, description ?? null, id]);
    },
    deleteTemplate(id: string) {
      db.transaction(() => {
        for (const t of ['versions', 'tags']) db.run(`DELETE FROM ${t} WHERE kind = 'template' AND item_id = ?`, [id]);
        db.run("DELETE FROM items WHERE kind = 'template' AND id = ?", [id]);
        db.run('DELETE FROM drafts WHERE template_id = ?', [id]);
        db.run('DELETE FROM thumbnails WHERE template_id = ?', [id]);
      });
    },
    getThumbnail(id: string): string | null {
      return db.one<{ html: string }>('SELECT html FROM thumbnails WHERE template_id = ?', [id])?.html ?? null;
    },
    saveThumbnail(id: string, html: string) {
      db.run('INSERT OR REPLACE INTO thumbnails (template_id, html, updated_at) VALUES (?, ?, ?)', [id, html, now()]);
    },
    getMeta(key: string): string | null {
      return db.one<{ value: string }>('SELECT value FROM meta WHERE key = ?', [key])?.value ?? null;
    },
    setMeta(key: string, value: string) {
      db.run('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', [key, value]);
    },
    counts() {
      const n = (sql: string) => db.one<{ n: number }>(sql)?.n ?? 0;
      return {
        templates: n("SELECT COUNT(*) AS n FROM items WHERE kind = 'template'"),
        versions: n("SELECT COUNT(*) AS n FROM versions WHERE kind = 'template'"),
        components: n("SELECT COUNT(*) AS n FROM items WHERE kind = 'component'"),
        themes: n("SELECT COUNT(*) AS n FROM items WHERE kind = 'theme'"),
      };
    },
  };
}

export type { TemplateInfo };
