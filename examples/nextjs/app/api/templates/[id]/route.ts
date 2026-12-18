import { handle, notFound } from '@/lib/server/http';
import { templates } from '@/lib/server/store';

type Ctx = { params: Promise<{ id: string }> };

/** The template's info and its latest design. */
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { id } = await params;
  const info = await templates.get(id);
  const latest = info && (await templates.version(id, 'latest'));
  if (!info || !latest) throw notFound(`template "${id}"`);
  return { info, design: latest.design };
});
