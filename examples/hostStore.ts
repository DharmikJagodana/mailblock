import type { EmailDesign } from "../src/types/design";
import type { ComponentCatalog, ComponentContent, ComponentInfo, ComponentVersion, SaveComponentRequest, Tags, ThemeCatalog, ThemeInfo, ThemeVersion, VersionInfo } from "../src/types/library";
import type { ThemeContent } from "../src/types/theme";
import type { VersionPageRequest } from "../src/types/editor";
import { listPage, versionPage } from "../src/library/versions";
import { MailblocksError } from '../src/api/functions';
import { ErrorCode } from "../src/types/enums";

export interface SaveInfo {
  /** Set or change the display name (required the first time). */
  name?: string;
  description?: string;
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

/** The catalog mailblock reads, plus the writes your app does. */
export interface ComponentStore extends ComponentCatalog {
  createComponentVersion(id: string, content: ComponentContent, info: SaveInfo): Promise<ComponentVersion>;
  setComponentTag(id: string, tag: string, version: number | null): Promise<void>;
}

export interface TemplateStore {
  listTemplates(): Promise<TemplateInfo[]>;
  getTemplate(id: string): Promise<TemplateInfo | null>;
  listTemplateVersions(id: string): Promise<VersionInfo[]>;
  getTemplateVersion(id: string, version: number): Promise<TemplateVersion | null>;
  createTemplateVersion(id: string, design: EmailDesign, info: SaveInfo): Promise<TemplateVersion>;
  setTemplateTag(id: string, tag: string, version: number | null): Promise<void>;
}

export interface ThemeStore extends ThemeCatalog {
  createThemeVersion(id: string, theme: ThemeContent, info: SaveInfo): Promise<ThemeVersion>;
  setThemeTag(id: string, tag: string, version: number | null): Promise<void>;
}

/** Tag names: a letter first, and not "latest", a number or v1, v2... which always mean versions. */
export function checkTagName(tag: string): void {
  if (!/^[a-zA-Z][\w.-]{0,63}$/.test(tag)) throw new MailblocksError(ErrorCode.InvalidInput, `Tag "${tag}" must start with a letter and use letters, digits, "_", "-" or ".".`);
  if (tag === 'latest' || /^v?\d+$/i.test(tag)) throw new MailblocksError(ErrorCode.InvalidInput, `"${tag}" is reserved. "latest", numbers and v1, v2... always mean versions.`);
}

/** An onSaveComponent handler for the editor that stores the component in this store. */
export function saveComponentTo(store: ComponentStore) {
  return async (req: SaveComponentRequest) => {
    let id = req.componentId;
    if (!id) {
      const base = (req.name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'component';
      id = (await store.getComponent(base)) ? `${base}-${Date.now().toString(36)}` : base;
    }
    const v = await store.createComponentVersion(id, req.content, { ...(req.name ? { name: req.name } : {}), ...(req.note ? { note: req.note } : {}) });
    return { componentId: v.componentId, version: v.version };
  };
}

/** A VersionSource for the editor's History panel over a template in this store. */
export function templateVersions(store: TemplateStore, templateId: string) {
  return {
    // A real store pages in its database query; this one pages the full list.
    list: async (page: VersionPageRequest) => versionPage(await store.listTemplateVersions(templateId), page),
    get: async (v: number) => (await store.getTemplateVersion(templateId, v))?.design ?? null,
  };
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

interface Entry<I, V> {
  info: I;
  versions: V[];
}

/** An in-memory ComponentStore, TemplateStore and ThemeStore. */
export function createMemoryLibrary(now: () => string = () => new Date().toISOString()): ComponentStore & TemplateStore & ThemeStore {
  const components = new Map<string, Entry<ComponentInfo, ComponentVersion>>();
  const templates = new Map<string, Entry<TemplateInfo, TemplateVersion>>();
  const themes = new Map<string, Entry<ThemeInfo, ThemeVersion>>();

  const versionsOf = <V extends { version: number; createdAt: string; note?: string; createdBy?: string }>(e: Entry<{ tags: Record<string, number> }, V>): VersionInfo[] =>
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

  const setTag = (e: Entry<{ id: string; tags: Record<string, number>; latestVersion: number }, unknown> | undefined, id: string, tag: string, version: number | null) => {
    if (!e) throw new MailblocksError(ErrorCode.NotFound, `No "${id}".`);
    checkTagName(tag);
    if (version === null) delete e.info.tags[tag];
    else {
      if (!Number.isInteger(version) || version < 1 || version > e.info.latestVersion) throw new MailblocksError(ErrorCode.NotFound, `"${id}" has no version ${version}.`);
      e.info.tags[tag] = version;
    }
  };

  function save<I extends { id: string; name: string; description?: string; latestVersion: number; tags: Record<string, number>; updatedAt?: string }, V>(
    map: Map<string, Entry<I, V>>,
    id: string,
    info: SaveInfo,
    make: (version: number, at: string) => V
  ): V {
    let e = map.get(id);
    if (!e) {
      if (!info.name) throw new MailblocksError(ErrorCode.InvalidInput, `"${id}" is new; give it a name.`);
      e = { info: { id, name: info.name, latestVersion: 0, tags: {} } as unknown as I, versions: [] };
      map.set(id, e);
    }
    const at = now();
    if (info.name) e.info.name = info.name;
    if (info.description !== undefined) e.info.description = info.description;
    const v = make(e.info.latestVersion + 1, at);
    e.versions.push(v);
    e.info.latestVersion += 1;
    e.info.updatedAt = at;
    return clone(v);
  }

  return {
    async listComponents(page) {
      // A real store pages in its database query; this one pages the full list.
      return listPage([...components.values()].map((e) => clone(e.info)), page);
    },
    async getComponent(id) {
      const e = components.get(id);
      return e ? clone(e.info) : null;
    },
    async listComponentVersions(id, page) {
      const e = components.get(id);
      return listPage(e ? versionsOf(e) : [], page);
    },
    async getComponentVersion(id, version) {
      const v = components.get(id)?.versions[version - 1];
      return v ? clone(v) : null;
    },
    async createComponentVersion(id, content: ComponentContent, info) {
      return save(components, id, info, (version, createdAt) => ({ ...clone(content), componentId: id, version, createdAt, ...(info.note ? { note: info.note } : {}), ...(info.createdBy ? { createdBy: info.createdBy } : {}) }));
    },
    async setComponentTag(id, tag, version) {
      setTag(components.get(id) as never, id, tag, version);
    },

    async listTemplates() {
      return [...templates.values()].map((e) => clone(e.info));
    },
    async getTemplate(id) {
      const e = templates.get(id);
      return e ? clone(e.info) : null;
    },
    async listTemplateVersions(id) {
      const e = templates.get(id);
      return e ? versionsOf(e) : [];
    },
    async getTemplateVersion(id, version) {
      const v = templates.get(id)?.versions[version - 1];
      return v ? clone(v) : null;
    },
    async createTemplateVersion(id, design: EmailDesign, info) {
      return save(templates, id, info, (version, createdAt) => ({ templateId: id, version, design: clone(design), createdAt, ...(info.note ? { note: info.note } : {}), ...(info.createdBy ? { createdBy: info.createdBy } : {}) }));
    },
    async setTemplateTag(id, tag, version) {
      setTag(templates.get(id) as never, id, tag, version);
    },

    async listThemes(page) {
      return listPage([...themes.values()].map((e) => clone(e.info)), page);
    },
    async getTheme(id) {
      const e = themes.get(id);
      return e ? clone(e.info) : null;
    },
    async listThemeVersions(id, page) {
      const e = themes.get(id);
      return listPage(e ? versionsOf(e) : [], page);
    },
    async getThemeVersion(id, version) {
      const v = themes.get(id)?.versions[version - 1];
      return v ? clone(v) : null;
    },
    async createThemeVersion(id, theme: ThemeContent, info) {
      return save(themes, id, info, (version, createdAt) => ({ themeId: id, version, theme: clone(theme), createdAt, ...(info.note ? { note: info.note } : {}), ...(info.createdBy ? { createdBy: info.createdBy } : {}) }));
    },
    async setThemeTag(id, tag, version) {
      setTag(themes.get(id) as never, id, tag, version);
    },
  };
}

export type { ComponentContent, ComponentInfo, ComponentVersion, ThemeInfo, ThemeVersion, VersionInfo } from '../src/types';
