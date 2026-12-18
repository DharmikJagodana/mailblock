/**
 * Keeps types, enums and messages in their central places:
 *   src/types/      every interface and type alias (enums.ts holds every fixed set of strings)
 *   src/catalog/    every error, warning and change message
 * Code elsewhere imports them. See docs/guide/conventions.md.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const ROOT = join(__dirname, '..');
const SRC = join(ROOT, 'src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === 'locales' ? [] : files(p);
    return /\.tsx?$/.test(name) && !name.endsWith('.d.ts') ? [p] : [];
  });
}

const all = files(SRC).map((p) => ({ rel: relative(SRC, p).replace(/\\/g, '/'), sf: ts.createSourceFile(p, readFileSync(p, 'utf8'), ts.ScriptTarget.Latest, true) }));
const where = (sf: ts.SourceFile, n: ts.Node) => `${relative(SRC, sf.fileName)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;

function walk(sf: ts.SourceFile, visit: (n: ts.Node) => void) {
  const go = (n: ts.Node) => {
    visit(n);
    ts.forEachChild(n, go);
  };
  go(sf);
}

const isStringLiteralType = (n: ts.TypeNode) => ts.isLiteralTypeNode(n) && ts.isStringLiteral(n.literal);
/** Pick<X, 'a' | 'b'>, Omit<...>, Record<'a' | 'b', ...>: unions of property names, not values. */
const KEY_HELPERS = new Set(['Pick', 'Omit', 'Extract', 'Exclude', 'Record', 'Partial', 'Required']);
const inKeyHelper = (n: ts.Node) => {
  let p = n.parent;
  while (p && ts.isUnionTypeNode(p)) p = p.parent;
  return !!p && ts.isTypeReferenceNode(p) && KEY_HELPERS.has(p.typeName.getText());
};

describe('central types, enums and messages', () => {
  it('declares every interface and type alias in src/types', () => {
    const out: string[] = [];
    for (const { rel, sf } of all) {
      if (rel.startsWith('types/')) continue;
      walk(sf, (n) => {
        if (ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n)) out.push(`${where(sf, n)} ${n.name.text}`);
      });
    }
    expect(out, 'Move these to src/types (internal-only ones to src/types/internal.ts)').toEqual([]);
  });

  it('defines fixed sets of strings only as enums in src/types/enums.ts', () => {
    const out: string[] = [];
    for (const { rel, sf } of all) {
      if (rel === 'types/enums.ts') continue;
      walk(sf, (n) => {
        if (ts.isUnionTypeNode(n) && !ts.isUnionTypeNode(n.parent) && n.types.filter(isStringLiteralType).length >= 2 && !inKeyHelper(n)) out.push(`${where(sf, n)} ${n.getText()}`);
        if (ts.isCallExpression(n) && n.expression.getText() === 'z.enum' && n.arguments[0] && ts.isArrayLiteralExpression(n.arguments[0])) out.push(`${where(sf, n)} z.enum([...])`);
      });
    }
    expect(out, 'Add an enum to src/types/enums.ts and use it (z.enum(enumValues(X)) for zod)').toEqual([]);
  });

  it('takes error and warning text from src/catalog', () => {
    const out: string[] = [];
    const literal = (e: ts.Expression | undefined) => !!e && (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e) || ts.isTemplateExpression(e));
    for (const { rel, sf } of all) {
      if (rel.startsWith('catalog/')) continue;
      walk(sf, (n) => {
        if (ts.isNewExpression(n) && /Error$/.test(n.expression.getText()) && literal(n.arguments?.[n.expression.getText() === 'MailblocksError' ? 1 : 0])) out.push(`${where(sf, n)} ${n.getText().slice(0, 80)}`);
        if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'push' && /warnings$/i.test(n.expression.expression.getText()) && literal(n.arguments[0])) out.push(`${where(sf, n)} ${n.getText().slice(0, 80)}`);
      });
    }
    expect(out, 'Add the sentence to ErrorText or WarningText in src/catalog').toEqual([]);
  });
});
