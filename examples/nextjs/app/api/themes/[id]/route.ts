import { handle, notFound } from '@/lib/server/http';
import { themes } from '@/lib/server/store';

type Ctx = { params: Promise<{ id: string }> };
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { id } = await params;
  const info = await themes.get(id);
  if (!info) throw notFound(`theme "${id}"`);
  return info;
});
