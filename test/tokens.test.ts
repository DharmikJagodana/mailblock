import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTokenCss, darkTokens, lightTokens, mergeTokens, tokensToCssVars } from '../src/editor/design/tokens';

const file = join(__dirname, '../src/editor/styles.css');
const START = '/* @tokens:start (generated from design/tokens.ts by `npm run tokens`; do not edit by hand) */';
const END = '/* @tokens:end */';

describe('editor design tokens', () => {
  it('styles.css carries the generated token layer', () => {
    const css = readFileSync(file, 'utf8');
    const i = css.indexOf(START);
    const j = css.indexOf(END);
    expect(i).toBeGreaterThan(-1);
    const want = `${START}\n${buildTokenCss()}\n${END}`;
    const have = css.slice(i, j + END.length);
    if (process.env.UPDATE_TOKENS) writeFileSync(file, css.slice(0, i) + want + css.slice(j + END.length));
    else expect(have).toBe(want);
  });

  it('every variable the stylesheet reads is defined', () => {
    const css = readFileSync(file, 'utf8');
    const defined = new Set([...Object.keys(tokensToCssVars(lightTokens)), '--mb-color-scheme', '--mb-link', '--mb-link-deco', '--mb-icon-size', '--mb-dir', '--mb-keyboard-offset', '--mb-field-rows', '--mb-dock-panel', '--mb-dock-rail', '--mb-tracking']);
    const used = new Set([...css.matchAll(/var\((--mb-[a-z0-9-]+)/g)].map((m) => m[1]));
    expect([...used].filter((v) => !defined.has(v))).toEqual([]);
  });

  it('light and dark define the same tokens', () => {
    expect(Object.keys(tokensToCssVars(darkTokens)).sort()).toEqual(Object.keys(tokensToCssVars(lightTokens)).sort());
  });

  it('merges overrides deeply', () => {
    const t = mergeTokens(lightTokens, { color: { accent: '#ff0055' }, radius: { md: '0px' } });
    expect(t.color.accent).toBe('#ff0055');
    expect(t.color.text).toBe(lightTokens.color.text);
    expect(t.radius.md).toBe('0px');
    expect(tokensToCssVars({ color: { accentSoft: '#fff' } })).toEqual({ '--mb-color-accent-soft': '#fff' });
  });
});
