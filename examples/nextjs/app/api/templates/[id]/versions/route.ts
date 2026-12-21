import { assertValidDesign } from '@mailblock/core/api';
import { handle } from '@/lib/server/http';
import { renderAllLanguages } from '@/lib/server/render';
import { HttpError, templates } from '@/lib/server/store';

type Ctx = { params: Promise<{ id: string }> };

/** One page of versions, newest first: ?cursor=&limit= → { items, next }. */
export const GET = handle(async (req: Request, { params }: Ctx) => {
  const { id } = await params;
  const url = new URL(req.url);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 20)));
  return templates.versions(id, url.searchParams.get('cursor'), limit);
});

/** Save a new version. Body: { design, note?, expected? }. */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const { id } = await params;
  if (req.headers.get('x-simulate-failure')) throw new HttpError(503, 'Simulated outage: the database is unavailable.');
  const body = (await req.json()) as { design: unknown; note?: string; expected?: number; name?: string };
  // Never trust a design from the browser as-is. (importJson is not a validator: it turns
  // {} or { rows: 'x' } into an empty email with no issues reported. See FRICTION.md #9.)
  let design;
  try {
    design = assertValidDesign(body.design);
  } catch (e) {
    throw new HttpError(400, e instanceof Error ? e.message : 'Invalid design.');
  }
  const { html, warnings } = await renderAllLanguages(design);
  const saved = await templates.save(id, design, { note: body.note, expected: body.expected, name: body.name, createdBy: 'You', html });
  return { ...saved, warnings };
});
