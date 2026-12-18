/**
 * Finds hard-coded strings that should come from a central place.
 *
 *   npm run strings        list them (exits 1 when there are any)
 *   npm run strings:fix    rewrite the ones it can, then list the rest
 *
 * The command line runs scripts/strings.ts, which calls this module.
 *
 * What it catches, with the TypeScript type checker:
 *   1. A string literal where the code expects an enum: `type === 'button'`,
 *      `{ dir: 'rtl' }`, `case 'error':`, `createBlock('heading')`. Write the
 *      member instead: BlockType.Button, Direction.Rtl, IssueLevel.Error.
 *   2. An enum member used where the code expects some other string, e.g.
 *      `role={RepeaterLayout.List}`. The values match, but the name is wrong:
 *      write the plain string there.
 *
 * Strings the platform owns (DOM attributes, CSS, Intl options, keys, typeof)
 * are not enums, so they pass. Text the editor shows goes through t() (see
 * test/ui-text.ts); error and warning text comes from src/catalog (see
 * test/central.test.ts). test/strings.test.ts runs this check with npm test.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENUMS_FILE = join(ROOT, 'src/types/enums.ts');
/** Folders whose code must use the enums. Tests and fixtures may write plain JSON values. */
const SCOPE = ['src', 'mcp/src', 'examples', 'playground', 'demo'].map((d) => join(ROOT, d) + '/');
const SKIP = [join(ROOT, 'src/types/'), join(ROOT, 'src/catalog/'), '/locales/', join(ROOT, 'src/editor/messages.ts')];

export interface StringFinding {
  file: string;
  line: number;
  kind: 'use-enum' | 'not-an-enum';
  text: string;
  /** What to write instead. */
  suggestion: string;
  start: number;
  end: number;
}

type EnumMap = Record<string, Record<string, string>>; // enum -> value -> member

function readEnums(sf: ts.SourceFile): EnumMap {
  const out: EnumMap = {};
  for (const st of sf.statements) {
    if (!ts.isVariableStatement(st)) continue;
    for (const d of st.declarationList.declarations) {
      const init = d.initializer;
      if (!ts.isIdentifier(d.name) || !init || !ts.isAsExpression(init) || !ts.isObjectLiteralExpression(init.expression)) continue;
      const m: Record<string, string> = {};
      for (const p of init.expression.properties) if (ts.isPropertyAssignment(p) && ts.isStringLiteral(p.initializer)) m[p.initializer.text] = p.name.getText(sf);
      out[d.name.text] = m;
    }
  }
  return out;
}

function program(): ts.Program {
  const cfgPath = join(ROOT, 'tsconfig.json');
  const cfg = ts.parseJsonConfigFileContent(ts.readConfigFile(cfgPath, ts.sys.readFile).config, ts.sys, ROOT);
  const mcp = ts.sys.readDirectory(join(ROOT, 'mcp/src'), ['.ts']);
  return ts.createProgram([...cfg.fileNames, ...mcp], cfg.options);
}

export function findStrings(prog: ts.Program = program()): StringFinding[] {
  const checker = prog.getTypeChecker();
  const enums = readEnums(prog.getSourceFile(ENUMS_FILE)!);
  const sets = Object.entries(enums).map(([n, m]) => [n, new Set(Object.keys(m))] as const);

  const literals = (t: ts.Type) => {
    const s = new Set<string>();
    for (const x of t.isUnion() ? t.types : [t]) if (x.isStringLiteral()) s.add(x.value);
    return s;
  };
  /** The enum the expected type stands for, if it is one. */
  const enumOf = (t: ts.Type | undefined, value: string): string | null => {
    if (!t) return null;
    if (t.flags & ts.TypeFlags.TypeParameter) t = checker.getBaseConstraintOfType(t) ?? t;
    const alias = t.aliasSymbol?.getName();
    if (alias === 'FieldType' && enums.KnownFieldType[value]) return 'KnownFieldType';
    if (alias && enums[alias]?.[value]) return alias;
    const lits = literals(t);
    if (!lits.has(value) || lits.size < 2) return null;
    const exact = sets.filter(([, s]) => s.size === lits.size && [...lits].every((v) => s.has(v)));
    if (exact.length === 1) return exact[0][0];
    const within = sets.filter(([, s]) => s.has(value) && [...s].every((v) => lits.has(v)));
    if (within.length === 1) return within[0][0];
    if (lits.size >= 3) {
      const around = sets.filter(([, s]) => [...lits].every((v) => s.has(v)));
      if (around.length === 1) return around[0][0];
    }
    return null;
  };
  /** The type a value at this spot is checked against. */
  const expected = (n: ts.Expression): ts.Type[] => {
    let node: ts.Node = n;
    while (ts.isParenthesizedExpression(node.parent)) node = node.parent;
    const p = node.parent;
    if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) {
      const other = p.left === node ? p.right : p.left;
      const types = [checker.getTypeAtLocation(other)];
      // After narrowing, the declared type of a property still names the enum.
      if (ts.isPropertyAccessExpression(other)) {
        const sym = checker.getSymbolAtLocation(other.name);
        if (sym?.valueDeclaration) types.push(checker.getTypeOfSymbolAtLocation(sym, sym.valueDeclaration));
      }
      return types;
    }
    if (ts.isCaseClause(p)) return [checker.getTypeAtLocation(p.parent.parent.expression)];
    const c = checker.getContextualType(n);
    return c ? [c] : [];
  };

  const out: StringFinding[] = [];
  for (const sf of prog.getSourceFiles()) {
    const file = sf.fileName;
    if (!SCOPE.some((d) => file.startsWith(d)) || SKIP.some((s) => file.includes(s))) continue;
    const add = (n: ts.Node, kind: StringFinding['kind'], suggestion: string, node: ts.Node = n) =>
      out.push({ file: relative(ROOT, file), line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, kind, text: node.getText(sf), suggestion, start: node.getStart(sf), end: node.getEnd() });
    const visit = (n: ts.Node) => {
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
        const p = n.parent;
        const isName = (ts.isPropertyAssignment(p) && p.name === n) || ts.isLiteralTypeNode(p) || ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p) || ts.isComputedPropertyName(p) || (ts.isElementAccessExpression(p) && p.argumentExpression === n) || ts.isModuleDeclaration(p) || ts.isImportTypeNode(p.parent);
        if (!isName) {
          const name = expected(n).map((t) => enumOf(t, n.text)).find(Boolean);
          if (name) {
            const member = `${name}.${enums[name][n.text]}`;
            if (ts.isJsxAttribute(p)) add(n, 'use-enum', `{${member}}`);
            else add(n, 'use-enum', member);
          }
        }
      } else if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && enums[n.expression.text] && file !== ENUMS_FILE) {
        const name = n.expression.text;
        const value = Object.entries(enums[name]).find(([, m]) => m === n.name.text)?.[0];
        if (value !== undefined) {
          const ok = expected(n).some((t) => enumOf(t, value) === name || t.aliasSymbol?.getName() === name || (t.isUnion() && t.types.some((u) => u.aliasSymbol?.getName() === name)));
          // A lone literal type (after narrowing) that only this enum holds is fine too.
          const lone = expected(n).some((t) => t.isStringLiteral() && t.value === value && sets.filter(([, s]) => s.has(value)).length === 1);
          if (!ok && !lone && !isDeclarationSite(n)) {
            const jsx = ts.isJsxExpression(n.parent) && ts.isJsxAttribute(n.parent.parent);
            add(n, 'not-an-enum', jsx ? `"${value}"` : `'${value}'`, jsx ? n.parent : n);
          }
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}

/** Spots where any member is fine: building a record keyed by the enum, passing the enum object itself. */
function isDeclarationSite(n: ts.PropertyAccessExpression): boolean {
  const p = n.parent;
  return ts.isComputedPropertyName(p) || ts.isTypeQueryNode(p) || ts.isQualifiedName(p);
}

/** Rewrite findings in place and add the enum imports they need. Returns how many it changed. */
export function fixStrings(findings: StringFinding[]): number {
  const byFile = new Map<string, StringFinding[]>();
  for (const f of findings) byFile.set(f.file, [...(byFile.get(f.file) ?? []), f]);
  for (const [rel, list] of byFile) {
    const abs = join(ROOT, rel);
    let src = readFileSync(abs, 'utf8');
    for (const f of [...list].sort((a, b) => b.start - a.start)) src = src.slice(0, f.start) + f.suggestion + src.slice(f.end);
    const needed = [...new Set(list.filter((f) => f.kind === 'use-enum').map((f) => f.suggestion.replace(/[{}]/g, '').split('.')[0]))];
    if (needed.length) {
      let spec = relative(dirname(abs), ENUMS_FILE).replace(/\.ts$/, '').replace(/\\/g, '/');
      if (!spec.startsWith('.')) spec = './' + spec;
      const re = new RegExp(`^import \\{([^}]*)\\} from '${spec.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}';$`, 'm');
      const m = src.match(re);
      if (m) {
        const names = new Set([...m[1].split(',').map((s) => s.trim()).filter(Boolean), ...needed]);
        src = src.replace(re, `import { ${[...names].sort().join(', ')} } from '${spec}';`);
      } else {
        // Drop the names from a type-only import (the value import brings the type too), then add the value import.
        src = src.replace(/^import type \{([^}]*)\} from '([^']*types(?:\/enums)?)';$/gm, (line, names: string, from: string) => {
          const keep = names.split(',').map((s) => s.trim()).filter((s) => s && !needed.includes(s));
          return keep.length ? `import type { ${keep.join(', ')} } from '${from}';` : '';
        });
        const lines = src.split('\n');
        let last = -1;
        for (let i = 0; i < lines.length; i++) if (/^import .*;$/.test(lines[i]) || (/^import /.test(lines[i]) && (last = i) >= 0)) last = i;
        lines.splice(last + 1, 0, `import { ${needed.sort().join(', ')} } from '${spec}';`);
        src = lines.join('\n');
      }
    }
    writeFileSync(abs, src);
  }
  return findings.length;
}
