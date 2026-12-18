import { handle, notFound } from '@/lib/server/http';
import { templates } from '@/lib/server/store';

type Ctx = { params: Promise<{ id: string; version: string }> };

/** One version's design (what VersionSource.get returns). */
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { id, version } = await params;
  const v = await templates.version(id, Number(version));
  if (!v) throw notFound(`version ${version} of "${id}"`);
  return v.design;
});
