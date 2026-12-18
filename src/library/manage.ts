/**
 * Reading components from the catalog your app provides. Nothing here saves:
 * creating components and versions is up to your app.
 */
import { MailblocksError } from '../api/functions';
import { detachComponent } from '../api/components';
import type { EmailDesign, VersionSpec } from '../schema/types';
import type { ComponentSource, ComponentVersion } from './types';
import { resolveVersion } from './versions';

/** A component's content at "latest", a number, "v3" or a tag. */
export async function getComponentAt(source: ComponentSource, id: string, spec: VersionSpec = 'latest'): Promise<ComponentVersion> {
  const c = await source.getComponent(id);
  if (!c) throw new MailblocksError('not_found', `No component "${id}".`);
  const n = resolveVersion(c, spec);
  const v = await source.getComponentVersion(id, n);
  if (!v) throw new MailblocksError('not_found', `Component "${id}" version ${n} was not found.`);
  return v;
}

/** Replace a linked row with an editable copy of the version it currently uses. */
export async function detachComponentRow(source: ComponentSource, design: EmailDesign, rowId: string) {
  const row = design.rows.find((r) => r.id === rowId);
  if (!row?.component) throw new MailblocksError('invalid_input', `Row "${rowId}" is not a linked component.`);
  const content = await getComponentAt(source, row.component.componentId, row.component.version);
  return detachComponent(design, { rowId, content });
}
