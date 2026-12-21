import { describe, expect, it } from 'vitest';
import * as api from '../src/api';
import * as lib from '../src/library';
import * as host from '../examples/hostStore';
import { renderEmail } from '../src/render/node';
import { validateDesign } from '../src/schema';
import { renderData } from './fixtures/deal';

let clock = 0;
const now = () => new Date(Date.UTC(2026, 11, 15, 0, 0, clock++)).toISOString();

async function setup() {
  const store = host.createMemoryLibrary(now);
  // A footer built with the functional API, then saved as a component.
  let { design } = api.createDesign();
  const f = api.addRow(design, { row: { name: 'Footer', blocks: [[{ type: 'text', props: { html: '<p>© Acme 2026</p>' } }, { type: 'button', props: { text: 'Contact us', href: 'https://acme.test' } }]] } });
  const [textId, buttonId] = f.design.rows[0].columns[0].blocks.map((b) => b.id);
  const slots = [{ id: 'cta', label: 'Button text', blockId: buttonId, prop: 'text' }];
  const v1 = await store.createComponentVersion('footer', api.componentFromRows(f.design, { rowIds: [f.id], slots }), { name: 'Brand footer', note: 'first' });
  // v2 changes the legal line.
  const changed = api.updateBlock(f.design, { blockId: textId, props: { html: '<p>© Acme Group 2027</p>' } }).design;
  await store.createComponentVersion('footer', api.componentFromRows(changed, { rowIds: [f.id], slots }), { note: 'new legal name' });
  return { store, v1 };
}

describe('versions', () => {
  it('resolves latest, numbers, v-numbers and tags', () => {
    const info = { id: 'x', latestVersion: 3, tags: { stable: 2 } };
    expect(lib.resolveVersion(info, 'latest')).toBe(3);
    expect(lib.resolveVersion(info, 1)).toBe(1);
    expect(lib.resolveVersion(info, 'v2')).toBe(2);
    expect(lib.resolveVersion(info, '3')).toBe(3);
    expect(lib.resolveVersion(info, 'stable')).toBe(2);
    expect(() => lib.resolveVersion(info, 'v9')).toThrow(/no version v9/);
    expect(() => lib.resolveVersion(info, 'beta')).toThrow(/no tag "beta"/);
  });

  it('reads versions and tags from the host catalog', async () => {
    const { store, v1 } = await setup();
    expect(v1.version).toBe(1);
    expect((await store.getComponent('footer'))!.latestVersion).toBe(2);
    await store.setComponentTag('footer', 'stable', 1);
    const versions = lib.asPage(await store.listComponentVersions('footer')).items;
    expect(versions.map((v) => [v.version, v.tags, v.note])).toEqual([
      [2, ['latest'], 'new legal name'],
      [1, ['stable'], 'first'],
    ]);
    expect((await lib.getComponentAt(store, 'footer', 'stable')).version).toBe(1);
  });
});

describe('linked components in templates', () => {
  it('render at the chosen version, with slot overrides, and report what was used', async () => {
    const { store } = await setup();
    await store.setComponentTag('footer', 'stable', 1);
    let { design } = api.createDesign();
    design = api.addRow(design, { row: { blocks: [[{ type: 'heading', props: { html: 'Hi {{item.name}}' } }]] } }).design;
    const link = api.insertComponent(design, { componentId: 'footer', overrides: { cta: 'Reply to us' } });
    design = link.design;
    expect(validateDesign(design).issues).toEqual([]);

    const latest = await renderEmail(design, { data: renderData, components: store });
    expect(latest.html).toContain('Acme Group 2027');
    expect(latest.html).toContain('Reply to us');
    expect(latest.components).toEqual([{ rowId: link.id, componentId: 'footer', requested: 'latest', version: 2 }]);

    const pinned = api.setComponentVersion(design, { rowId: link.id, version: 'stable' }).design;
    const old = await renderEmail(pinned, { components: store });
    expect(old.html).toContain('Acme 2026');
    expect(old.html).not.toContain('Acme Group');

    // A new footer version reaches every template on "latest", not the pinned one.
    const v2 = await lib.getComponentAt(store, 'footer', 2);
    v2.rows[0].columns[0].blocks[0].props = { ...v2.rows[0].columns[0].blocks[0].props, html: '<p>© Acme Holdings 2028</p>' } as never;
    await store.createComponentVersion('footer', v2, { note: 'holdings' });
    expect((await renderEmail(design, { components: store })).html).toContain('Acme Holdings 2028');
    expect((await renderEmail(pinned, { components: store })).html).toContain('Acme 2026');

    // Without a store the linked row is left out with a warning.
    const bare = await renderEmail(design);
    expect(bare.warnings.join(' ')).toContain('not resolved');
  });

  it('handles the same component twice, missing components and bad slot values', async () => {
    const { store } = await setup();
    let { design } = api.createDesign();
    design = api.insertComponent(design, { componentId: 'footer', version: 1 }).design;
    design = api.insertComponent(design, { componentId: 'footer', version: 'v2', overrides: { cta: 42 } }).design;
    const r = await lib.resolveDesign(design, store);
    const ids = r.design.rows.flatMap((x) => [x.id, ...x.columns.flatMap((c) => [c.id, ...c.blocks.map((b) => b.id)])]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(r.used.map((u) => u.version)).toEqual([1, 2]);
    expect(r.warnings.join(' ')).toContain("doesn't fit button.text");
    const missing = api.insertComponent(design, { componentId: 'ghost' }).design;
    await expect(lib.resolveDesign(missing, store)).rejects.toThrow(/"ghost" was not found/);
    expect((await lib.resolveDesign(missing, store, { onMissing: 'skip' })).warnings.join(' ')).toContain('ghost');
  });

  it('pins every use and detaches a linked row', async () => {
    const { store } = await setup();
    let { design } = api.createDesign();
    const a = api.insertComponent(design, { componentId: 'footer' });
    design = api.insertComponent(a.design, { componentId: 'footer', version: 1, position: 0 }).design;
    const pinnedAll = api.setComponentVersionEverywhere(design, { componentId: 'footer', version: 'v1' });
    expect(pinnedAll.count).toBe(2);
    expect(api.listComponentRefs(pinnedAll.design).map((u) => u.version)).toEqual(['v1', 'v1']);

    const det = await lib.detachComponentRow(store, design, a.id);
    expect(det.design.rows.find((r) => r.id === a.id)).toBeUndefined();
    expect(det.design.rows.some((r) => r.component)).toBe(true);
    expect(api.listComponentRefs(det.design)).toHaveLength(1);
    expect(JSON.stringify(det.design)).toContain('Acme Group 2027');
  });

  it('works through the operation registry', () => {
    const { design } = api.createDesign();
    const out = api.applyOperations(design, [
      { op: 'insert_component', input: { componentId: 'footer', version: 'stable' } },
      { op: 'set_component_overrides', input: { rowId: '$1', overrides: { cta: 'Hi' } } },
    ]);
    expect(out.ok).toBe(true);
    if (out.ok) expect(api.runOperation('list_component_refs', out.design, {})).toMatchObject({ ok: true, result: [{ componentId: 'footer', version: 'stable', overrides: { cta: 'Hi' } }] });
  });
});

describe('versionPage', () => {
  const v = (n: number) => ({ version: n, createdAt: `2026-01-0${n}T00:00:00Z`, tags: [] });
  it('pages a full list newest first, with a cursor for the next page', async () => {
    const { versionPage } = await import('../src/library/versions');
    const all = [v(1), v(4), v(2), v(5), v(3)];
    const p1 = versionPage(all, { limit: 2 });
    expect(p1.items.map((x) => x.version)).toEqual([5, 4]);
    expect(p1.next).toBe('4');
    const p2 = versionPage(all, { cursor: p1.next!, limit: 2 });
    expect(p2.items.map((x) => x.version)).toEqual([3, 2]);
    const p3 = versionPage(all, { cursor: p2.next!, limit: 2 });
    expect(p3.items.map((x) => x.version)).toEqual([1]);
    expect(p3.next).toBeNull();
  });
});

describe('setSubject', () => {
  it('keeps the subject in design.meta and drops an empty one', async () => {
    const { setSubject } = await import('../src/schema/ops');
    const { createDesign } = await import('../src/schema/defaults');
    const d = setSubject({ ...createDesign(), meta: { source: 'test' } }, 'Hello {{item.name}}');
    expect(d.meta).toEqual({ source: 'test', subject: 'Hello {{item.name}}' });
    expect(setSubject(d, '').meta).toEqual({ source: 'test' });
  });
});
