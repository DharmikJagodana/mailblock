import type { EmailDesign } from '../schema/types';
import { MailblocksError } from '../api/functions';
import { checkTagName } from './versions';
import type { ComponentContent, ComponentInfo, ComponentStore, ComponentVersion, SaveInfo, TemplateInfo, TemplateStore, TemplateVersion, ThemeInfo, ThemeStore, ThemeVersion, VersionInfo } from './types';
import type { ThemeContent } from '../theme/types';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

interface Entry<I, V> {
  info: I;
  versions: V[];
}

/**
 * An in-memory ComponentStore, TemplateStore and ThemeStore. Good for tests, demos and as
 * a reference when writing a store over your own database.
 */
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
    if (!e) throw new MailblocksError('not_found', `No "${id}".`);
    checkTagName(tag);
    if (version === null) delete e.info.tags[tag];
    else {
      if (!Number.isInteger(version) || version < 1 || version > e.info.latestVersion) throw new MailblocksError('not_found', `"${id}" has no version ${version}.`);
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
      if (!info.name) throw new MailblocksError('invalid_input', `"${id}" is new; give it a name.`);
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
    async listComponents() {
      return [...components.values()].map((e) => clone(e.info));
    },
    async getComponent(id) {
      const e = components.get(id);
      return e ? clone(e.info) : null;
    },
    async listComponentVersions(id) {
      const e = components.get(id);
      return e ? versionsOf(e) : [];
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

    async listThemes() {
      return [...themes.values()].map((e) => clone(e.info));
    },
    async getTheme(id) {
      const e = themes.get(id);
      return e ? clone(e.info) : null;
    },
    async listThemeVersions(id) {
      const e = themes.get(id);
      return e ? versionsOf(e) : [];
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
