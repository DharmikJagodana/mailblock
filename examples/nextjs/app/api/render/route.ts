import type { EmailDesign } from '@mailblock/core/schema';
import { renderEmail } from '@mailblock/core/render/node';
import { handle, notFound } from '@/lib/server/http';
import { serverCatalogs, templates } from '@/lib/server/store';

/**
 * GET /api/render?template=welcome&version=40&language=de
 * What a send pipeline does: load a stored version and render it, with no editor.
 */
export const GET = handle(async (req: Request) => {
  const url = new URL(req.url);
  const id = url.searchParams.get('template') ?? '';
  const v = url.searchParams.get('version');
  const stored = await templates.version(id, v ? Number(v) : 'latest');
  if (!stored) throw notFound(`template "${id}"`);
  const r = await renderEmail(stored.design as EmailDesign, { language: url.searchParams.get('language'), ...serverCatalogs });
  return new Response(r.html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
});
