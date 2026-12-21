import { handle, notFound } from '@/lib/server/http';
import { components } from '@/lib/server/store';

type Ctx = { params: Promise<{ id: string; version: string }> };
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { id, version } = await params;
  const v = await components.version(id, Number(version));
  if (!v) throw notFound(`version ${version} of "${id}"`);
  return v;
});
