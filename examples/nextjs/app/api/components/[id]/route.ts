import { handle, notFound } from '@/lib/server/http';
import { components } from '@/lib/server/store';

type Ctx = { params: Promise<{ id: string }> };
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { id } = await params;
  const info = await components.get(id);
  if (!info) throw notFound(`component "${id}"`);
  return info;
});
