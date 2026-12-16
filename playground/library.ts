import * as api from '../src/api';
import { createMemoryLibrary, publishTheme, saveRowsAsComponent, tagComponentVersion, tagThemeVersion } from '../src/library';
import type { ComponentStore, TemplateStore, ThemeStore } from '../src/library';
import type { EmailDesign } from '../src/schema/types';
import { demoDesign } from './demo';

/** A demo library with a brand header (v1 navy, v2 purple, "stable" = v1) and a footer (v1, v2). */
export async function demoLibrary(): Promise<{ store: ReturnType<typeof createMemoryLibrary>; design: EmailDesign }> {
  const store = createMemoryLibrary();
  return { store, design: await seedDemoLibrary(store) };
}

/**
 * Fills any store (memory, SQLite, your API) with the demo's shared header and
 * footer, two themes and a "welcome" template with three versions. Returns the
 * current design, linked to them.
 */
export async function seedDemoLibrary(store: ComponentStore & TemplateStore & ThemeStore, templateId = 'welcome', name = 'Welcome email'): Promise<EmailDesign> {
  let design = demoDesign();
  const header = design.rows.find((r) => r.name === 'Brand header')!;
  const footer = design.rows.find((r) => r.name === 'Brand footer')!;
  const headingId = header.columns[0].blocks[0].id;
  const footerTextId = footer.columns[0].blocks[1].id;

  const headerSlots = [{ id: 'title', label: 'Header title', blockId: headingId, prop: 'html' }];
  await saveRowsAsComponent(store, design, { rowIds: [header.id], componentId: 'brand-header', name: 'Brand header', slots: headerSlots, note: 'Navy' });
  const purple = api.updateRow(design, { rowId: header.id, props: { contentBackgroundColor: '#5b21b6' } }).design;
  await saveRowsAsComponent(store, purple, { rowIds: [header.id], componentId: 'brand-header', slots: headerSlots, note: 'Purple rebrand' });
  await tagComponentVersion(store, 'brand-header', 'stable', 1);

  const footerSlots = [{ id: 'line', label: 'Footer line', blockId: footerTextId, prop: 'html' }];
  await saveRowsAsComponent(store, design, { rowIds: [footer.id], componentId: 'brand-footer', name: 'Brand footer', slots: footerSlots, note: 'First version' });
  const withLegal = api.updateBlock(design, { blockId: footerTextId, props: { html: '<p>{{company.name}} · {{company.website}}<br>You get this email because you are a customer. <a href="{{unsubscribe_url}}">Unsubscribe</a></p>' } }).design;
  await saveRowsAsComponent(store, withLegal, { rowIds: [footer.id], componentId: 'brand-footer', slots: footerSlots, note: 'Adds unsubscribe line' });

  // Themes: an agency base (fonts, spacing) and a client theme on top of it.
  await publishTheme(store, 'agency-base', {
    name: 'Agency base',
    tokens: { font: { heading: "Georgia, 'Times New Roman', serif" }, radius: { md: 8 }, layout: { gutter: 28 } },
    elements: { row: { default: { padding: '{space.sm} {layout.gutter}' } } },
  }, { name: 'Agency base', note: 'Fonts and spacing' });
  const acme = (primary: string, accent: string) => ({
    name: 'Acme',
    extends: { themeId: 'agency-base' },
    tokens: { color: { primary, link: '{color.primary}', accent, inverse: '#111827', surfaceMuted: '#f5f3ff' } },
    dark: { color: { background: '#0f1420', surface: '#1a2133', surfaceMuted: '#232b40', text: '#e6e9f0', heading: '#ffffff', link: '#c4b5fd' } },
  });
  await publishTheme(store, 'acme', acme('#5b21b6', '#f59e0b'), { name: 'Acme', note: 'Purple' });
  await publishTheme(store, 'acme', acme('#0f766e', '#f97316'), { note: 'Teal refresh' });
  await tagThemeVersion(store, 'acme', 'stable', 1);
  design = api.setTheme(design, { themeId: 'acme', version: 'stable' }).design;

  design = api.linkRows(design, { rowIds: [header.id], componentId: 'brand-header', version: 'stable' }).design;
  design = api.linkRows(design, { rowIds: [footer.id], componentId: 'brand-footer', version: 'latest' }).design;

  // Template history for the History panel: a first draft, a copy edit, then the current design.
  const firstDraft = { ...design, rows: design.rows.slice(0, Math.max(2, design.rows.length - 3)) };
  await store.createTemplateVersion(templateId, firstDraft, { name, note: 'First draft', createdBy: 'Dana' });
  const heading = design.rows.flatMap((r) => r.columns.flatMap((c) => c.blocks)).find((b) => b.type === 'heading' && b.id !== headingId);
  const copyEdit = heading ? api.updateBlock(design, { blockId: heading.id, props: { html: 'Your deal is moving' } }).design : design;
  await store.createTemplateVersion(templateId, copyEdit, { note: 'Copy edits', createdBy: 'Sam' });
  await store.createTemplateVersion(templateId, design, { note: 'Added the line items table', createdBy: 'Dana' });
  await store.setTemplateTag(templateId, 'live', 2);
  return design;
}
