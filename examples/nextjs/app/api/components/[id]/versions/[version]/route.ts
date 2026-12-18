import { handle } from '@/lib/server/http';
import { components } from '@/lib/server/store';

type Ctx = { params: Promise<{ id: string; version: string }> };
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { id, version } = await params;
  return components.version(id, Number(version));
});
