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
