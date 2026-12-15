import { MailblocksError } from '../api/functions';
import { instantiate } from '../api/components';
import type { EmailDesign, Row, RowGroup, VersionSpec } from '../schema/types';
import type { ComponentSource, ComponentVersion } from './types';
import { resolveVersion } from './versions';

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
  /** What to do when a component or version can't be found. Default "error". */
  onMissing?: 'error' | 'skip';
  /** Linked components inside components are resolved up to this depth. Default 5. */
  maxDepth?: number;
}

/**
 * Replace every linked row with the component's rows at the version it asks
 * for. Ids inside each instance get the linked row's id as prefix, so the
 * same component can appear twice. Each (component, version) is fetched once.
 */
export async function resolveDesign(
  design: EmailDesign,
  source: ComponentSource,
  opts: ResolveOptions = {}
): Promise<{ design: EmailDesign; used: ResolvedUse[]; warnings: string[] }> {
  const used: ResolvedUse[] = [];
  const warnings: string[] = [];
  const infoCache = new Map<string, Promise<Awaited<ReturnType<ComponentSource['getComponent']>>>>();
  const versionCache = new Map<string, Promise<ComponentVersion | null>>();
  const info = (id: string) => (infoCache.has(id) ? infoCache.get(id)! : (infoCache.set(id, source.getComponent(id)), infoCache.get(id)!));
  const version = (id: string, n: number) => {
    const k = `${id}@${n}`;
    if (!versionCache.has(k)) versionCache.set(k, source.getComponentVersion(id, n));
    return versionCache.get(k)!;
  };
  const missing = (msg: string) => {
    if (opts.onMissing === 'skip') warnings.push(msg);
    else throw new MailblocksError('not_found', msg);
  };

  async function expand(rows: Row[], groups: Record<string, RowGroup>, depth: number, chain: string[]): Promise<Row[]> {
    const out: Row[] = [];
    for (const row of rows) {
      const ref = row.component;
      if (!ref) {
        out.push(row);
        continue;
      }
      if (chain.includes(ref.componentId)) {
        missing(`Component "${ref.componentId}" contains itself.`);
        continue;
      }
      if (depth > (opts.maxDepth ?? 5)) {
        missing(`Components are nested too deeply at "${ref.componentId}".`);
        continue;
      }
      const meta = await info(ref.componentId);
      if (!meta) {
        missing(`Component "${ref.componentId}" was not found.`);
        continue;
      }
      let n: number;
      try {
        n = resolveVersion(meta, ref.version);
      } catch (e) {
        missing((e as Error).message);
        continue;
      }
      const content = await version(ref.componentId, n);
      if (!content) {
        missing(`Component "${ref.componentId}" version ${n} was not found.`);
        continue;
      }
      if (depth === 0) used.push({ rowId: row.id, componentId: ref.componentId, requested: ref.version, version: n });
      const inst = instantiate(content, ref.overrides, (id) => `${row.id}__${id}`);
      inst.warnings.forEach((w) => warnings.push(`${meta.name}: ${w}`));
      Object.assign(groups, inst.groups);
      const inner = await expand(inst.rows, groups, depth + 1, [...chain, ref.componentId]);
      // The instance inherits the linked row's group and visibility.
      for (const r of inner) {
        out.push({
          ...r,
          group: r.group ?? row.group ?? null,
          condition: r.condition ?? row.condition ?? null,
          hideOn: r.hideOn ?? row.hideOn ?? null,
          locked: r.locked || row.locked || undefined,
        });
      }
    }
    return out;
  }

  if (!design.rows.some((r) => r.component)) return { design, used, warnings };
  const groups = { ...(design.groups ?? {}) };
  const rows = await expand(design.rows, groups, 0, []);
  return { design: { ...design, rows, groups }, used, warnings };
}
