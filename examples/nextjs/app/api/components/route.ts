import type { SaveComponentRequest } from '@mailblock/core/library';
import { handle } from '@/lib/server/http';
import { paged } from '@/lib/server/paging';
import { components, HttpError } from '@/lib/server/store';

export const GET = handle(async (req: Request) => paged(await components.list(), req));

/** onSaveComponent lands here: a new component, or a new version of one. */
export const POST = handle(async (req: Request) => {
  const r = (await req.json()) as SaveComponentRequest;
  let id = r.componentId;
  if (!id) {
    if (!r.name?.trim()) throw new HttpError(400, 'A new component needs a name.');
    const base = r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'component';
    id = (await components.exists(base)) ? `${base}-${Date.now().toString(36)}` : base;
  }
  return components.save(id, r.content, { name: r.name, note: r.note, createdBy: 'You' });
});
