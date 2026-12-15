/**
 * A store that keeps components, templates, themes and drafts as JSON files
 * in one folder, so the MCP server works without a database:
 *
 *   <dir>/components/<id>.json   { info, versions[] }
 *   <dir>/templates/<id>.json
 *   <dir>/themes/<id>.json
 *   <dir>/drafts/<id>.json       { id, name, updatedAt, design }
 *
 * Versions are immutable; every save adds one. Files are written atomically
 * (temp file, then rename). Fine for one user or a small team; use your own
 * database behind the same interfaces for more.
 */
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  ComponentContent,
  ComponentInfo,
  ComponentStore,
  ComponentVersion,
  SaveInfo,
  TemplateInfo,
  TemplateStore,
  TemplateVersion,
  ThemeInfo,
  ThemeStore,
  ThemeVersion,
  VersionInfo,
} from '@mailblocks/core/library';
import { checkTagName } from '@mailblocks/core/library';
import { MailblocksError } from '@mailblocks/core/api';
import type { EmailDesign } from '@mailblocks/core/schema';
import type { ThemeContent } from '@mailblocks/core/theme';

export interface Draft {
  id: string;
  name: string;
  updatedAt: string;
  design: EmailDesign;
}

export interface DraftStore {
  listDrafts(): Promise<Omit<Draft, 'design'>[]>;
  getDraft(id: string): Promise<Draft | null>;
  saveDraft(id: string, design: EmailDesign, name?: string): Promise<Draft>;
}

export type FileLibrary = ComponentStore & TemplateStore & ThemeStore & DraftStore & { dir: string };

type Info = { id: string; name: string; description?: string; latestVersion: number; tags: Record<string, number>; updatedAt?: string };
interface Entry<V> {
  info: Info;
  versions: V[];
}

const ID = /^[a-zA-Z0-9][\w.-]{0,99}$/;
export function checkId(id: string, what = 'id'): string {
  if (!ID.test(id) || id.includes('..')) throw new MailblocksError('invalid_input', `${what} "${id}" must start with a letter or digit and use letters, digits, "_", "-" or "." (100 at most).`);
  return id;
}

export function createFileLibrary(dir: string, now: () => string = () => new Date().toISOString()): FileLibrary {
  const path = (kind: string, id: string) => join(dir, kind, `${checkId(id)}.json`);
  async function read<T>(kind: string, id: string): Promise<T | null> {
    try {
      return JSON.parse(await readFile(path(kind, id), 'utf8')) as T;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }
  async function write(kind: string, id: string, value: unknown) {
    await mkdir(join(dir, kind), { recursive: true });
    const file = path(kind, id);
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, JSON.stringify(value, null, 2));
    await rename(tmp, file);
  }
  async function list<T>(kind: string): Promise<T[]> {
    let names: string[] = [];
    try {
      names = (await readdir(join(dir, kind))).filter((n) => n.endsWith('.json'));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw e;
    }
    const out: T[] = [];
    for (const n of names.sort()) {
      const v = await read<T>(kind, n.slice(0, -5));
      if (v) out.push(v);
    }
    return out;
  }
  const versionsOf = (e: Entry<{ version: number; createdAt: string; note?: string; createdBy?: string }>): VersionInfo[] =>
    e.versions
      .map((v) => ({
        version: v.version,
        createdAt: v.createdAt,
        ...(v.note ? { note: v.note } : {}),
        ...(v.createdBy ? { createdBy: v.createdBy } : {}),
        tags: Object.entries(e.info.tags)
          .filter(([, n]) => n === v.version)
          .map(([t]) => t)
          .concat(v.version === e.versions.length ? ['latest'] : []),
      }))
      .reverse();

  async function save<V>(kind: string, id: string, info: SaveInfo, make: (version: number, at: string) => V): Promise<V> {
    let e = await read<Entry<V>>(kind, id);
    if (!e) {
      if (!info.name) throw new MailblocksError('invalid_input', `"${id}" is new; give it a name.`);
      e = { info: { id, name: info.name, latestVersion: 0, tags: {} }, versions: [] };
    }
    const at = now();
    if (info.name) e.info.name = info.name;
    if (info.description !== undefined) e.info.description = info.description;
    const v = make(e.info.latestVersion + 1, at);
    e.versions.push(v);
    e.info.latestVersion += 1;
    e.info.updatedAt = at;
    await write(kind, id, e);
    return v;
  }
  async function setTag(kind: string, id: string, tag: string, version: number | null) {
    const e = await read<Entry<unknown>>(kind, id);
    if (!e) throw new MailblocksError('not_found', `No "${id}".`);
    checkTagName(tag);
    if (version === null) delete e.info.tags[tag];
    else {
      if (!Number.isInteger(version) || version < 1 || version > e.info.latestVersion) throw new MailblocksError('not_found', `"${id}" has no version ${version}.`);
      e.info.tags[tag] = version;
    }
    await write(kind, id, e);
  }
  const extra = (info: SaveInfo) => ({ ...(info.note ? { note: info.note } : {}), ...(info.createdBy ? { createdBy: info.createdBy } : {}) });

  return {
    dir,
    // Components
    listComponents: async () => (await list<Entry<ComponentVersion>>('components')).map((e) => e.info as ComponentInfo),
    getComponent: async (id) => ((await read<Entry<ComponentVersion>>('components', id))?.info as ComponentInfo) ?? null,
    listComponentVersions: async (id) => {
      const e = await read<Entry<ComponentVersion>>('components', id);
      return e ? versionsOf(e) : [];
    },
    getComponentVersion: async (id, version) => (await read<Entry<ComponentVersion>>('components', id))?.versions[version - 1] ?? null,
    createComponentVersion: (id, content: ComponentContent, info) => save<ComponentVersion>('components', id, info, (version, createdAt) => ({ ...content, componentId: id, version, createdAt, ...extra(info) })),
    setComponentTag: (id, tag, version) => setTag('components', id, tag, version),
    // Templates
    listTemplates: async () => (await list<Entry<TemplateVersion>>('templates')).map((e) => e.info as TemplateInfo),
    getTemplate: async (id) => ((await read<Entry<TemplateVersion>>('templates', id))?.info as TemplateInfo) ?? null,
    listTemplateVersions: async (id) => {
      const e = await read<Entry<TemplateVersion>>('templates', id);
      return e ? versionsOf(e) : [];
    },
    getTemplateVersion: async (id, version) => (await read<Entry<TemplateVersion>>('templates', id))?.versions[version - 1] ?? null,
    createTemplateVersion: (id, design: EmailDesign, info) => save<TemplateVersion>('templates', id, info, (version, createdAt) => ({ templateId: id, version, design, createdAt, ...extra(info) })),
    setTemplateTag: (id, tag, version) => setTag('templates', id, tag, version),
    // Themes
    listThemes: async () => (await list<Entry<ThemeVersion>>('themes')).map((e) => e.info as ThemeInfo),
    getTheme: async (id) => ((await read<Entry<ThemeVersion>>('themes', id))?.info as ThemeInfo) ?? null,
    listThemeVersions: async (id) => {
      const e = await read<Entry<ThemeVersion>>('themes', id);
      return e ? versionsOf(e) : [];
    },
    getThemeVersion: async (id, version) => (await read<Entry<ThemeVersion>>('themes', id))?.versions[version - 1] ?? null,
    createThemeVersion: (id, theme: ThemeContent, info) => save<ThemeVersion>('themes', id, info, (version, createdAt) => ({ themeId: id, version, theme, createdAt, ...extra(info) })),
    setThemeTag: (id, tag, version) => setTag('themes', id, tag, version),
    // Drafts
    listDrafts: async () => (await list<Draft>('drafts')).map(({ design: _d, ...rest }) => rest),
    getDraft: (id) => read<Draft>('drafts', id),
    saveDraft: async (id, design, name) => {
      const prev = await read<Draft>('drafts', id);
      const d: Draft = { id, name: name ?? prev?.name ?? id, updatedAt: now(), design };
      await write('drafts', id, d);
      return d;
    },
  };
}
