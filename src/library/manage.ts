/**
 * Reading components from the catalog your app provides. Nothing here saves:
 * creating components and versions is up to your app.
 */
import type { ComponentSource, ComponentVersion, EmailDesign, VersionSpec } from '../types';
import { MailblocksError } from '../api/functions';
import { detachComponent } from '../api/components';
import { resolveVersion } from './versions';
import { ErrorText } from '../catalog';
import { ErrorCode } from '../types/enums';

/** A component's content at "latest", a number, "v3" or a tag. */
export async function getComponentAt(source: ComponentSource, id: string, spec: VersionSpec = 'latest'): Promise<ComponentVersion> {
  const c = await source.getComponent(id);
  if (!c) throw new MailblocksError(ErrorCode.NotFound, ErrorText.noComponent(id));
  const n = resolveVersion(c, spec);
  const v = await source.getComponentVersion(id, n);
  if (!v) throw new MailblocksError(ErrorCode.NotFound, ErrorText.noComponentVersion(id, n));
  return v;
}

/** Replace a linked row with an editable copy of the version it currently uses. */
export async function detachComponentRow(source: ComponentSource, design: EmailDesign, rowId: string) {
  const row = design.rows.find((r) => r.id === rowId);
  if (!row?.component) throw new MailblocksError(ErrorCode.InvalidInput, ErrorText.notLinkedRow(rowId));
  const content = await getComponentAt(source, row.component.componentId, row.component.version);
  return detachComponent(design, { rowId, content });
}
