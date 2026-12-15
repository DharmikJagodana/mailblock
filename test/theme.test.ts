import { describe, expect, it } from 'vitest';
import * as api from '../src/api';
import * as lib from '../src/library';
import * as theme from '../src/theme';
import { renderEmail } from '../src/render/node';
import { validateDesign } from '../src/schema';

let clock = 0;
const now = () => new Date(Date.UTC(2026, 11, 15, 0, 0, clock++)).toISOString();

const ACME: theme.ThemeContent = {
  name: 'Acme',
  tokens: { color: { primary: '#5b21b6', link: '{color.primary}', inverse: '#111827' }, font: { heading: 'Georgia, serif' }, radius: { md: 10 } },
  dark: { color: { surface: '#1a2133', background: '#0f1420', text: '#e6e9f0', link: '#c4b5fd' } },
  elements: { row: { default: { padding: '{space.md} {layout.gutter}' } } },
};

/** A small design: hero row, a text + button row, a card column. */
function design() {
  let d = api.createDesign().design;
  const hero = api.addRow(d, { row: { variant: 'hero', blocks: [[{ type: 'heading', props: { html: 'Hello' } }, { type: 'text', props: { html: '<p>Intro <a href="https://x.test">link</a></p>' } }]] } });
  d = hero.design;
  const body = api.addRow(d, { row: { columns: 2, blocks: [[{ type: 'button', props: { text: 'Buy' } }, { type: 'button', variant: 'outline', props: { text: 'More' } }], [{ type: 'text', variant: 'small' }]] } });
  d = body.design;
  const card = d.rows[1].columns[1].id;
  d = api.setVariant(d, { id: card, variant: 'card' }).design;
  return { d, heroId: hero.id, rowId: body.id, cardId: card };
}

describe('tokens', () => {
  it('resolves references, aliases and mixed strings', () => {
    const r = theme.tokenResolver({ color: { primary: '#5b21b6', link: '{color.primary}' }, space: { lg: 24 }, layout: { gutter: 32 } } as never);
    expect(r.value('{color.link}')).toBe('#5b21b6');
    expect(r.value('{space.lg}')).toBe(24);
    expect(r.value('{space.lg} {layout.gutter}')).toBe('24px 32px');
    expect(r.value('{{item.name}}')).toBe('{{item.name}}');
    expect(r.value({ width: 2, color: '{color.primary}' })).toEqual({ width: 2, color: '#5b21b6' });
    expect(r.value('{color.nope}')).toBe('{color.nope}');
    expect([...r.missing]).toEqual(['{color.nope}']);
  });

  it('accepts tokens in designs and rejects bad themes', () => {
    let d = api.createDesign().design;
    const a = api.addRow(d, { row: { blocks: [[{ type: 'heading', props: { fontSize: '{size.xl}', color: '{color.primary}' } }]] } });
    expect(validateDesign(a.design).ok).toBe(true);
    expect(theme.validateTheme(ACME).ok).toBe(true);
    expect(theme.validateTheme({ tokens: { color: { primary: 5 } } }).ok).toBe(false);
  });
});

describe('applyTheme', () => {
  it('fills styles through variant, element default and surface', () => {
    const { d, heroId, rowId, cardId } = design();
    const out = theme.applyTheme(api.setTheme(d, { themeId: 'acme' }).design, ACME);
    expect(out.warnings).toEqual([]);
    const hero = out.design.rows.find((r) => r.id === heroId)!;
    // hero variant: brand surface, bigger padding.
    expect(hero.surface).toBe('brand');
    expect(hero.props.contentBackgroundColor).toBe('#5b21b6');
    expect(hero.props.padding).toBe('40px 24px');
    const [heading, text] = hero.columns[0].blocks as any[];
    expect(heading.props.color).toBe('#ffffff');
    expect(heading.props.fontFamily).toBe('Georgia, serif');
    expect(heading.props.fontSize).toBe(26);
    expect(text.props.color).toBe('#ffffff');
    const row = out.design.rows.find((r) => r.id === rowId)!;
    // Element default from the theme (row.default padding).
    expect(row.props.padding).toBe('16px 24px');
    const [buy, more] = row.columns[0].blocks as any[];
    expect(buy.props.buttonColor).toBe('#5b21b6');
    expect(buy.props.borderRadius).toBe(10);
    expect(more.props.buttonColor).toBe('transparent');
    expect(more.props.border).toEqual({ width: 2, style: 'solid', color: '#5b21b6' });
    const card = row.columns.find((c) => c.id === cardId)!;
    expect(card.props.backgroundColor).toBe('#f2f3f5');
    expect(card.props.borderRadius).toBe(10);
    expect((card.blocks[0] as any).props.color).toBe('#6b7280');
    // Dark tokens become dark mode colours.
    expect(out.design.body.darkMode).toEqual({ backgroundColor: '#0f1420', contentBackgroundColor: '#1a2133', textColor: '#e6e9f0', linkColor: '#c4b5fd' });
  });

  it('keeps values a node set itself', () => {
    const { d, rowId } = design();
    const buyId = d.rows.find((r) => r.id === rowId)!.columns[0].blocks[0].id;
    const fixed = api.updateBlock(d, { blockId: buyId, props: { buttonColor: '#e11d48' } }).design;
    const out = theme.applyTheme(fixed, ACME);
    const buy = out.design.rows.find((r) => r.id === rowId)!.columns[0].blocks[0] as any;
    expect(buy.props.buttonColor).toBe('#e11d48');
    expect(buy.props.borderRadius).toBe(10);
  });

  it('template overrides change tokens for one design', () => {
    const { d, rowId } = design();
    let t = api.setTheme(d, { themeId: 'acme', version: 'stable' }).design;
    t = api.setThemeOverrides(t, { overrides: { color: { primary: '#0f766e' } } }).design;
    expect(t.theme).toEqual({ themeId: 'acme', version: 'stable', overrides: { color: { primary: '#0f766e' } } });
    const out = theme.applyTheme(t, ACME);
    expect((out.design.rows.find((r) => r.id === rowId)!.columns[0].blocks[0] as any).props.buttonColor).toBe('#0f766e');
    expect(api.setThemeOverrides(t, { overrides: { color: null } }).design.theme).toEqual({ themeId: 'acme', version: 'stable' });
  });

  it('warns about unknown variants and surfaces', () => {
    const { d, rowId } = design();
    let x = api.setVariant(d, { id: rowId, variant: 'nope' }).design;
    x = api.setSurface(x, { id: rowId, surface: 'ghost' }).design;
    const out = theme.applyTheme(x, ACME);
    expect(out.warnings.join(' ')).toMatch(/no surface "ghost"/);
    expect(out.warnings.join(' ')).toMatch(/no variant "row.nope"/);
  });

  it('converts fixed values to tokens', () => {
    const { d } = design();
    const t = theme.resolveTheme(null);
    const r = theme.tokenizeDesign(d, t);
    expect(r.replaced).toBeGreaterThan(3);
    expect(r.design.body.textColor).toBe('{color.text}');
    expect(r.design.body.linkColor).toBe('{color.link}');
    const button = r.design.rows[1].columns[0].blocks[0] as any;
    expect(button.props.buttonColor).toBe('{color.primary}');
  });

  it('resetStyle hands style back to the theme', () => {
    const { d, rowId } = design();
    const buyId = d.rows.find((r) => r.id === rowId)!.columns[0].blocks[0].id;
    const fixed = api.updateBlock(d, { blockId: buyId, props: { buttonColor: '#e11d48', text: 'Buy now' } }).design;
    const reset = api.resetStyle(fixed, { id: buyId }).design;
    const b = reset.rows.find((r) => r.id === rowId)!.columns[0].blocks[0] as any;
    expect(b.props.buttonColor).toBe('#0a66c2');
    expect(b.props.text).toBe('Buy now');
  });
});

describe('theme store and render', () => {
  it('versions, tags, extends and renders with the right version', async () => {
    const store = lib.createMemoryLibrary(now);
    await lib.publishTheme(store, 'base-brand', { name: 'Base brand', tokens: { font: { body: 'Helvetica, Arial, sans-serif' } } }, { name: 'Base brand' });
    await lib.publishTheme(store, 'acme', { ...ACME, extends: { themeId: 'base-brand' } }, { name: 'Acme' });
    await lib.tagThemeVersion(store, 'acme', 'stable', 1);
    await lib.publishTheme(store, 'acme', { ...ACME, extends: { themeId: 'base-brand' }, tokens: { ...ACME.tokens, color: { ...ACME.tokens!.color, primary: '#be123c' } } });
    await expect(lib.publishTheme(store, 'bad', { tokens: { color: { primary: 1 as never } } }, { name: 'Bad' })).rejects.toThrow(/not valid/);

    const stable = await lib.loadTheme(store, { themeId: 'acme', version: 'stable' });
    expect(stable.tokens.color.primary).toBe('#5b21b6');
    expect(stable.tokens.font.body).toBe('Helvetica, Arial, sans-serif');
    expect(stable.sources).toEqual([{ themeId: 'base-brand', version: 1 }, { themeId: 'acme', version: 1 }]);
    const latest = await lib.loadTheme(store, { themeId: 'acme' });
    expect(latest.tokens.color.primary).toBe('#be123c');

    const { d } = design();
    const html1 = await renderEmail(api.setTheme(d, { themeId: 'acme', version: 'stable' }).design, { themes: store });
    expect(html1.errors).toEqual([]);
    expect(html1.theme).toEqual([{ themeId: 'base-brand', version: 1 }, { themeId: 'acme', version: 1 }]);
    expect(html1.html).toContain('#5b21b6');
    expect(html1.html).toContain('eb-s-brand');
    expect(html1.html).toMatch(/prefers-color-scheme: dark/);
    const html2 = await renderEmail(api.setTheme(d, { themeId: 'acme' }).design, { themes: store });
    expect(html2.html).toContain('#be123c');
    expect(html2.html).not.toContain('#5b21b6');

    // Usages.
    await lib.saveTemplate(store, 'welcome', api.setTheme(d, { themeId: 'acme', version: 'stable' }).design, { name: 'Welcome' });
    expect(await lib.findThemeUsages(store, store, 'acme')).toEqual([{ templateId: 'welcome', templateVersion: 1, requested: 'stable', resolvesTo: 1, hasOverrides: false }]);
  });

  it('leaves designs without a theme unchanged', async () => {
    const { d } = design();
    const plain = { ...d, rows: d.rows.map((r) => ({ ...r, variant: undefined, columns: r.columns.map((c) => ({ ...c, variant: undefined, blocks: c.blocks.map((b) => ({ ...b, variant: undefined })) })) })) };
    const r = await renderEmail(plain as never);
    expect(r.theme).toEqual([]);
    expect(r.html).not.toContain('eb-s-');
  });

  it('registry exposes theme operations', () => {
    const { d, rowId } = design();
    const out = api.applyOperations(d, [
      { op: 'set_theme', input: { themeId: 'acme', version: 'v2' } },
      { op: 'set_surface', input: { id: rowId, surface: 'inverse' } },
      { op: 'set_theme_overrides', input: { overrides: { color: { accent: '#22c55e' } } } },
    ]);
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.design.theme?.version).toBe('v2');
      expect(out.design.rows.find((r) => r.id === rowId)!.surface).toBe('inverse');
    }
    expect(api.runOperation('validate_theme', null, { theme: ACME })).toEqual({ ok: true, result: { ok: true, issues: [] } });
  });
});
