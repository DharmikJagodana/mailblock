import { describe, expect, it, vi } from 'vitest';
import * as api from '../src/api';
import * as lib from '../src/library';
import * as host from '../examples/hostStore';
import { importJson } from '../src/schema';
import { renderEmail } from '../src/render/node';

describe('save as component keeps language versions', () => {
  async function setup() {
    let d = api.createDesign({ rows: [{ blocks: [[{ type: 'heading', props: { html: 'Welcome' } }, { type: 'button', props: { text: 'Open', href: 'https://a.example' } }]] }, { blocks: [[{ type: 'text', props: { html: '<p>Stays here</p>' } }]] }] }).design;
    const [h, b] = d.rows[0].columns[0].blocks;
    const t = d.rows[1].columns[0].blocks[0];
    d = api.addLanguage(d, { language: 'de' }).design;
    d = api.setTranslation(d, { language: 'de', content: { [`${h.id}.html`]: 'Willkommen', [`${b.id}.text`]: 'Öffnen', [`${t.id}.html`]: '<p>Bleibt hier</p>' } }).design;
    const store = host.createMemoryLibrary();
    const content = api.componentFromRows(d, { rowIds: [d.rows[0].id] });
    await store.createComponentVersion('hero', content, { name: 'Hero' });
    const linked = api.linkRows(d, { rowIds: [d.rows[0].id], componentId: 'hero' });
    return { d, h, b, t, store, content, linked };
  }

  it('copies the rows’ translations into the component and out of the template', async () => {
    const { content, linked, h, b, t, d } = await setup();
    expect(content.translations).toEqual({ de: { [`${h.id}.html`]: 'Willkommen', [`${b.id}.text`]: 'Öffnen' } });
    expect(Object.keys(linked.design.translations!.de.content)).toEqual([`${t.id}.html`]);
    // The linked row keeps the first row's id.
    expect(linked.id).toBe(d.rows[0].id);
  });

  it('renders the component in the reader’s language', async () => {
    const { linked, store } = await setup();
    const de = await renderEmail(linked.design, { language: 'de', components: store });
    expect(de.html).toContain('Willkommen');
    expect(de.html).toContain('Öffnen');
    expect(de.html).toContain('Bleibt hier');
    const en = await renderEmail(linked.design, { components: store });
    expect(en.html).toContain('Welcome');
    expect(en.html).not.toContain('Willkommen');
  });
});

describe('cached catalogs', () => {
  it('asks once per version, shares running reads, and refreshes info after the TTL or clear()', async () => {
    const store = host.createMemoryLibrary();
    let d = api.createDesign({ rows: [{ blocks: [[{ type: 'text' }]] }] }).design;
    await store.createComponentVersion('f', api.componentFromRows(d, { rowIds: [d.rows[0].id] }), { name: 'F' });
    const spy = { getComponent: vi.spyOn(store, 'getComponent'), getComponentVersion: vi.spyOn(store, 'getComponentVersion') };
    let t = 0;
    const c = lib.cachedComponents(store, { ttlMs: 1000, now: () => t });
    await Promise.all([c.getComponent('f'), c.getComponent('f'), c.getComponentVersion('f', 1), c.getComponentVersion('f', 1)]);
    expect(spy.getComponent).toHaveBeenCalledTimes(1);
    expect(spy.getComponentVersion).toHaveBeenCalledTimes(1);
    t = 5000;
    await c.getComponent('f');
    await c.getComponentVersion('f', 1);
    expect(spy.getComponent).toHaveBeenCalledTimes(2);
    expect(spy.getComponentVersion).toHaveBeenCalledTimes(1); // versions never change
    c.clear('f');
    await c.getComponent('f');
    expect(spy.getComponent).toHaveBeenCalledTimes(3);
  });

  it('does not keep a failed read', async () => {
    let n = 0;
    const c = lib.cachedThemes({ listThemes: async () => [], getTheme: async () => (n++ ? null : Promise.reject(new Error('down'))), listThemeVersions: async () => [], getThemeVersion: async () => null });
    await expect(c.getTheme('x')).rejects.toThrow('down');
    await expect(c.getTheme('x')).resolves.toBeNull();
  });
});

describe('importJson on things that are not designs', () => {
  it('reports what it threw away instead of returning a clean empty email', () => {
    expect(importJson({}).issues[0].path).toBe('design');
    expect(importJson({ rows: 'x', body: 5 }).issues.map((i) => i.path)).toEqual(['design.rows', 'design.body']);
    expect(importJson(api.createDesign().design).issues).toEqual([]);
  });
});

describe('httpCatalog', () => {
  function fakeApi() {
    const calls: string[] = [];
    const fetch = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url} ${JSON.stringify(init?.headers)}`);
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
      if (url === '/api/mb/components?limit=2') return json(200, { items: [{ id: 'a' }, { id: 'b' }], next: '2' });
      if (url === '/api/mb/components/a') return json(200, { id: 'a', latestVersion: 1, tags: {} });
      if (url === '/api/mb/components/nope') return json(404, { error: 'No such component' });
      if (url === '/api/mb/components' && init?.method === 'POST') return json(200, { componentId: 'x', version: 1 });
      if (url === '/api/mb/templates/t1/versions?limit=20&cursor=40') return json(200, { items: [{ version: 39 }], next: null });
      if (url === '/api/mb/themes') return json(500, { error: 'Database down' });
      return json(418, null);
    }) as unknown as typeof globalThis.fetch;
    return { calls, cat: lib.httpCatalog({ baseUrl: '/api/mb/', fetch, headers: async () => ({ authorization: 'Bearer t' }) }) };
  }

  it('reads pages, maps 404 to null, posts components and sends headers', async () => {
    const { calls, cat } = fakeApi();
    expect(await cat.components.listComponents({ limit: 2 })).toEqual({ items: [{ id: 'a' }, { id: 'b' }], next: '2' });
    expect((await cat.components.getComponent('a'))?.id).toBe('a');
    expect(await cat.components.getComponent('nope')).toBeNull();
    expect(await cat.saveComponent({ name: 'X', content: { rows: [], slots: [] } })).toEqual({ componentId: 'x', version: 1 });
    expect(await cat.versions('t1').list({ cursor: '40', limit: 20 })).toEqual({ items: [{ version: 39 }], next: null });
    expect(calls[0]).toContain('"authorization":"Bearer t"');
  });

  it('throws the API’s own error message', async () => {
    const { cat } = fakeApi();
    await expect(cat.themes.listThemes()).rejects.toThrow('Database down');
    await expect(cat.themes.getTheme('x')).rejects.toThrow(/HTTP 418/);
  });
});

describe('list paging helpers', () => {
  it('listPage, asPage and allPages', async () => {
    const all = Array.from({ length: 5 }, (_, i) => i);
    expect(lib.listPage(all, { limit: 2 })).toEqual({ items: [0, 1], next: '2' });
    expect(lib.listPage(all, { cursor: '4', limit: 2 })).toEqual({ items: [4], next: null });
    expect(lib.asPage([1, 2])).toEqual({ items: [1, 2], next: null });
    expect(await lib.allPages(async (p) => lib.listPage(all, p), 2)).toEqual(all);
  });

  it('linkVersion uses the preferred tag only where it exists', () => {
    const info = { tags: { stable: 2 }, latestVersion: 3 };
    expect(lib.linkVersion(info, 'stable')).toBe('stable');
    expect(lib.linkVersion({ tags: {}, latestVersion: 3 }, 'stable')).toBe('latest');
    expect(lib.linkVersion(info, 'v9')).toBe('latest');
    expect(lib.linkVersion(info, 2)).toBe(2);
    expect(lib.linkVersion(null, 'stable')).toBe('latest');
  });
});
