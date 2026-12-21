/**
 * The host's REST API, as one function from a Request to a Response. The
 * server mounts it at /api (app/api/[...path]); in local mode the browser
 * calls it directly as its `fetch`, over a store in IndexedDB. Same routes,
 * same checks, same JSON either way.
 *
 *   GET  /templates                         → TemplateInfo[]
 *   GET  /templates/:id                     → { info, design } (latest)
 *   GET  /templates/:id/versions            → { items, next }   ?cursor=&limit=
 *   POST /templates/:id/versions            → { version, createdAt, warnings }  body { design, note?, expected? }
 *   GET  /templates/:id/versions/:n         → EmailDesign
 *   GET  /components | /themes              → info list         ?cursor=&limit= pages it
 *   POST /components                        → { componentId, version }  (onSaveComponent)
 *   GET  /components/:id | /themes/:id      → info
 *   GET  /…/:id/versions                    → VersionInfo[]     ?cursor=&limit= pages it
 *   GET  /…/:id/versions/:n                 → ComponentVersion | ThemeVersion
 *   GET  /render?template=&version=&language= → text/html
 *
 * The REST shape for components, themes and template versions is the one
 * mailblock's httpCatalog reads (see its docs).
 */
import { assertValidDesign } from '@mailblock/core/api';
import { listPage, type SaveComponentRequest } from '@mailblock/core/library';
import type { EmailDesign } from '@mailblock/core/schema';
import type { RenderOptions, RenderResult } from '@mailblock/core/render';
import { HttpError, type Store } from './store';

/** renderEmail from @mailblock/core/render/node on the server, renderEmailInBrowser in the browser. */
export type Renderer = (design: EmailDesign, opts: RenderOptions) => Promise<RenderResult>;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body ?? null), { status, headers: { 'content-type': 'application/json' } });
const notFound = (what: string) => new HttpError(404, `No ${what}.`);

/** ?cursor=&limit= from a request, or undefined when the caller wants everything. */
function pageParams(url: URL) {
  const limit = url.searchParams.get('limit');
  if (!limit) return undefined;
  const cursor = url.searchParams.get('cursor');
  return { limit: Math.min(100, Math.max(1, Number(limit) || 20)), ...(cursor ? { cursor } : {}) };
}

export function createApi(store: Store, render: Renderer) {
  /** Render every language version, straight from the store. This is what a send pipeline would run. */
  async function renderAllLanguages(design: EmailDesign) {
    const languages = [null, ...Object.keys(design.translations ?? {})];
    const html: Record<string, string> = {};
    const warnings: string[] = [];
    for (const language of languages) {
      const r = await render(design, { language, ...store.renderCatalogs });
      html[language ?? 'main'] = r.html;
      warnings.push(...r.warnings.map((w) => `${language ?? 'main'}: ${typeof w === 'string' ? w : JSON.stringify(w)}`));
      if (r.errors?.length) warnings.push(...r.errors.map((e) => `${language ?? 'main'} error: ${typeof e === 'string' ? e : JSON.stringify(e)}`));
    }
    return { html, warnings };
  }

  async function route(req: Request, url: URL, parts: string[]): Promise<unknown> {
    const [kind, id, sub, n] = parts.map(decodeURIComponent);
    const get = req.method === 'GET';
    const post = req.method === 'POST';

    if (kind === 'render' && get && !id) {
      const tid = url.searchParams.get('template') ?? '';
      const v = url.searchParams.get('version');
      const stored = await store.templates.version(tid, v ? Number(v) : 'latest');
      if (!stored) throw notFound(`template "${tid}"`);
      const r = await render(stored.design, { language: url.searchParams.get('language'), ...store.renderCatalogs });
      return new Response(r.html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }

    if (kind === 'templates') {
      if (!id && get) return store.templates.list();
      if (id && !sub && get) {
        const info = await store.templates.get(id);
        const latest = info && (await store.templates.version(id, 'latest'));
        if (!info || !latest) throw notFound(`template "${id}"`);
        return { info, design: latest.design };
      }
      if (sub === 'versions' && !n && get) {
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 20)));
        return store.templates.versions(id, url.searchParams.get('cursor'), limit);
      }
      if (sub === 'versions' && !n && post) {
        if (req.headers.get('x-simulate-failure')) throw new HttpError(503, 'Simulated outage: the database is unavailable.');
        const body = (await req.json()) as { design: unknown; note?: string; expected?: number; name?: string };
        // Never trust a design from the browser as-is. (importJson is not a validator. See FRICTION.md #9.)
        let design;
        try {
          design = assertValidDesign(body.design);
        } catch (e) {
          throw new HttpError(400, e instanceof Error ? e.message : 'Invalid design.');
        }
        const { html, warnings } = await renderAllLanguages(design);
        const saved = await store.templates.save(id, design, { note: body.note, expected: body.expected, name: body.name, createdBy: 'You', html });
        return { ...saved, warnings };
      }
      if (sub === 'versions' && n && get) {
        const v = await store.templates.version(id, Number(n));
        if (!v) throw notFound(`version ${n} of "${id}"`);
        return v.design;
      }
    }

    if (kind === 'components' || kind === 'themes') {
      const table = kind === 'components' ? store.components : store.themes;
      if (!id && get) return listPage(await table.list(), pageParams(url));
      if (!id && post && kind === 'components') {
        const r = (await req.json()) as SaveComponentRequest;
        let cid = r.componentId;
        if (!cid) {
          if (!r.name?.trim()) throw new HttpError(400, 'A new component needs a name.');
          const base = r.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'component';
          cid = (await store.components.exists(base)) ? `${base}-${Date.now().toString(36)}` : base;
        }
        return store.components.save(cid, r.content, { name: r.name, note: r.note, createdBy: 'You' });
      }
      if (id && !sub && get) {
        const info = await table.get(id);
        if (!info) throw notFound(`${kind.slice(0, -1)} "${id}"`);
        return info;
      }
      if (sub === 'versions' && !n && get) return listPage(await table.versions(id), pageParams(url));
      if (sub === 'versions' && n && get) {
        const v = await table.version(id, Number(n));
        if (!v) throw notFound(`version ${n} of "${id}"`);
        return v;
      }
    }

    throw new HttpError(404, `No route for ${req.method} /${parts.join('/')}.`);
  }

  /** `base` is the path the API is mounted at, e.g. "/api". */
  return async function handle(req: Request, base = '/api'): Promise<Response> {
    try {
      const url = new URL(req.url);
      const path = url.pathname.startsWith(base) ? url.pathname.slice(base.length) : url.pathname;
      const out = await route(req, url, path.split('/').filter(Boolean));
      return out instanceof Response ? out : json(out);
    } catch (e) {
      // Only our own HttpError messages go back to the caller; anything else is logged, not shown.
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Something went wrong on the host. Check its log.' }, 500);
    }
  };
}
