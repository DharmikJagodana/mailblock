/**
 * Version management on top of your stores. Every function here reads and
 * writes only through the ComponentStore / TemplateStore you pass in.
 */
import { MailblocksError } from '../api/functions';
import { componentFromRows, detachComponent, linkRows, listComponentRefs } from '../api/components';
import type { EmailDesign, VersionSpec } from '../schema/types';
import { resolveDesign, ResolveOptions, ResolvedUse } from './resolve';
import type { ComponentContent, ComponentStore, ComponentVersion, SaveInfo, Slot, TemplateStore, TemplateVersion } from './types';
import { checkTagName, resolveVersion } from './versions';

async function componentInfo(store: Pick<ComponentStore, 'getComponent'>, id: string) {
  const c = await store.getComponent(id);
  if (!c) throw new MailblocksError('not_found', `No component "${id}".`);
  return c;
}
async function templateInfo(store: Pick<TemplateStore, 'getTemplate'>, id: string) {
  const t = await store.getTemplate(id);
  if (!t) throw new MailblocksError('not_found', `No template "${id}".`);
  return t;
}

/** A component's content at "latest", a number, "v3" or a tag. */
export async function getComponentAt(store: ComponentStore, id: string, spec: VersionSpec = 'latest'): Promise<ComponentVersion> {
  const n = resolveVersion(await componentInfo(store, id), spec);
  const v = await store.getComponentVersion(id, n);
  if (!v) throw new MailblocksError('not_found', `Component "${id}" version ${n} was not found.`);
  return v;
}

/** A template's saved design at "latest", a number, "v3" or a tag. */
export async function getTemplateAt(store: TemplateStore, id: string, spec: VersionSpec = 'latest'): Promise<TemplateVersion> {
  const n = resolveVersion(await templateInfo(store, id), spec);
  const v = await store.getTemplateVersion(id, n);
  if (!v) throw new MailblocksError('not_found', `Template "${id}" version ${n} was not found.`);
  return v;
}

/** Save a new component version. Its content is checked first. */
export async function publishComponent(store: ComponentStore, id: string, content: ComponentContent, info: SaveInfo = {}): Promise<ComponentVersion> {
  if (!content.rows?.length) throw new MailblocksError('invalid_input', 'A component needs at least one row.');
  return store.createComponentVersion(id, content, info);
}

/**
 * Save rows of a design as a new component version (a new component, or a
 * new version of an existing one). With link, the rows are replaced by a
 * linked row in the returned design.
 */
export async function saveRowsAsComponent(
  store: ComponentStore,
  design: EmailDesign,
  input: { rowIds: string[]; componentId: string; slots?: Slot[]; link?: boolean; linkVersion?: VersionSpec } & SaveInfo
): Promise<{ version: ComponentVersion; design: EmailDesign; rowId?: string }> {
  const content = componentFromRows(design, { rowIds: input.rowIds, slots: input.slots });
  const version = await publishComponent(store, input.componentId, content, input);
  if (!input.link) return { version, design };
  const linked = linkRows(design, { rowIds: input.rowIds, componentId: input.componentId, version: input.linkVersion ?? 'latest' });
  return { version, design: linked.design, rowId: linked.id };
}

/** Point a tag ("stable", "black-friday") at a version given as a number, "v3", "latest" or another tag. Null removes it. */
export async function tagComponentVersion(store: ComponentStore, id: string, tag: string, spec: VersionSpec | null): Promise<number | null> {
  checkTagName(tag);
  const n = spec === null ? null : resolveVersion(await componentInfo(store, id), spec);
  await store.setComponentTag(id, tag, n);
  return n;
}

export async function tagTemplateVersion(store: TemplateStore, id: string, tag: string, spec: VersionSpec | null): Promise<number | null> {
  checkTagName(tag);
  const n = spec === null ? null : resolveVersion(await templateInfo(store, id), spec);
  await store.setTemplateTag(id, tag, n);
  return n;
}

/** Save a template's design as its next version. */
export function saveTemplate(store: TemplateStore, id: string, design: EmailDesign, info: SaveInfo = {}): Promise<TemplateVersion> {
  return store.createTemplateVersion(id, design, info);
}

export interface Usage {
  templateId: string;
  templateVersion: number;
  rowId: string;
  /** What the template asks for. */
  requested: VersionSpec;
  /** The version that request means today. */
  resolvesTo: number | null;
}

/**
 * Which templates use a component, and which version each one gets. Checks
 * the latest version of every template, or every version with allVersions.
 */
export async function findComponentUsages(
  templates: TemplateStore,
  components: Pick<ComponentStore, 'getComponent'>,
  componentId: string,
  opts: { allVersions?: boolean } = {}
): Promise<Usage[]> {
  const meta = await components.getComponent(componentId);
  const out: Usage[] = [];
  for (const t of await templates.listTemplates()) {
    const versions = opts.allVersions ? Array.from({ length: t.latestVersion }, (_, i) => i + 1) : [t.latestVersion];
    for (const n of versions) {
      const tv = await templates.getTemplateVersion(t.id, n);
      if (!tv) continue;
      for (const use of listComponentRefs(tv.design)) {
        if (use.componentId !== componentId) continue;
        let resolvesTo: number | null = null;
        try {
          resolvesTo = meta ? resolveVersion(meta, use.version) : null;
        } catch {
          resolvesTo = null;
        }
        out.push({ templateId: t.id, templateVersion: n, rowId: use.rowId, requested: use.version, resolvesTo });
      }
    }
  }
  return out;
}

/** Replace a linked row with an editable copy of the version it currently uses. */
export async function detachComponentRow(store: ComponentStore, design: EmailDesign, rowId: string) {
  const row = design.rows.find((r) => r.id === rowId);
  if (!row?.component) throw new MailblocksError('invalid_input', `Row "${rowId}" is not a linked component.`);
  const content = await getComponentAt(store, row.component.componentId, row.component.version);
  return detachComponent(design, { rowId, content });
}

/**
 * Load a template at a version and resolve its components, ready to render.
 * `used` says which component versions went in, for logs and audits.
 */
export async function loadTemplate(
  templates: TemplateStore,
  components: ComponentStore,
  id: string,
  spec: VersionSpec = 'latest',
  opts: ResolveOptions = {}
): Promise<{ template: TemplateVersion; design: EmailDesign; used: ResolvedUse[]; warnings: string[] }> {
  const template = await getTemplateAt(templates, id, spec);
  const r = await resolveDesign(template.design, components, opts);
  return { template, ...r };
}
