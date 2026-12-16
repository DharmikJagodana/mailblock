/**
 * Finds every piece of text the editor shows, by reading the source with the
 * TypeScript parser. Used two ways:
 * - collectKeys(): the English strings that go through the translation lookup,
 *   which is what EDITOR_MESSAGES must list (npm run messages writes it).
 * - findHardCoded(): text that skips the lookup (JSX text, attributes,
 *   dialogs, sentences glued together with template literals). Each one is a
 *   string a translator can never reach, so the test that calls it fails.
 *
 * The rules, in short: show text through t('…') (or tx(issue.text) for text
 * from the core), or through a prop that the component itself translates
 * (TRANSLATED_PROPS below). Keys are fixed strings with {placeholders}, never
 * built with `${…}`. Anything that is not language (units, codes, examples)
 * goes in NOT_LANGUAGE with a reason.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { CALENDARS, NUMBERINGS } from '../src/data/dates';
import { DATE_PRESETS } from '../src/editor/formats';
import { BLOCK_NAMES } from '../src/text';
import { CLIENTS } from '../src/compat';

const root = join(__dirname, '..');
const editorDir = join(root, 'src/editor');

/** Component props that the component passes through t() itself. */
export const TRANSLATED_PROPS: Record<string, string[]> = {
  Field: ['label', 'hint'],
  Section: ['title'],
  Toggle: ['label'],
  TextInput: ['placeholder'],
  MergeTagInput: ['placeholder'],
  ConditionEditor: ['emptyLabel'],
  DateFormatInput: ['emptyLabel'],
  FieldDialog: ['title'],
};

/** Object properties whose string values are option labels; Select, Segmented and the shortcut list translate them. */
const OPTION_PROPS = new Set(['label', 'title', 'hint']);

/** Lists whose entries the editor translates where it shows them: variable name → properties. */
const TRANSLATED_LISTS: Record<string, string[]> = {
  DEFAULT_STARTERS: ['name', 'description'],
};

/** Text props on components or objects that must already be translated when passed. */
const TEXT_PROPS = new Set(['label', 'title', 'hint', 'placeholder', 'emptyLabel', 'ariaLabel', 'listLabel', 'alt', 'description', 'message', 'text', 'tooltip']);

/** Attributes of HTML elements that people (or screen readers) read. */
const DOM_TEXT_ATTRS = new Set(['title', 'aria-label', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'placeholder', 'alt', 'data-placeholder']);

/** Functions that translate their first argument. */
const TRANSLATE_FNS = new Set(['t', 'tr']);
/** Local names of the core text() helper in a file (import { text as tx } from '../text'). */
function textFns(s: Source): Set<string> {
  const names = new Set<string>();
  for (const st of s.sf.statements) {
    if (!ts.isImportDeclaration(st) || !/(^|\/)text$/.test((st.moduleSpecifier as ts.StringLiteral).text)) continue;
    const b = st.importClause?.namedBindings;
    if (b && ts.isNamedImports(b)) for (const el of b.elements) if ((el.propertyName ?? el.name).text === 'text') names.add(el.name.text);
  }
  return names;
}

/**
 * Strings that look like words but are not language: units, codes, formats and
 * examples of syntax. Exact matches only.
 */
export const NOT_LANGUAGE: Record<string, string> = {
  px: 'CSS unit',
  UTC: 'time zone code',
  USD: 'currency code',
  'en-US': 'locale code',
  'dd MMM yyyy': 'date pattern syntax',
  '{ "item": { "name": "…" } }': 'JSON example',
  'https://timer.example.com/t.gif?end={end}': 'URL example',
};

/** Email content the editor inserts (not editor text), by file and string. */
export const EMAIL_CONTENT: Record<string, string> = {
  'Inspector.tsx|Link': 'text of a new menu item in the email',
  'Starter.tsx|*': 'starter layouts: the email content they insert',
  'Sidebar.tsx|*': 'BLOCK_ALIASES: extra English search words, never shown',
};

const isContent = (file: string, x: string) => `${file}|${x}` in EMAIL_CONTENT || `${file}|*` in EMAIL_CONTENT;

const hasWords = (s: string) => /\p{L}{2}/u.test(s);
const isLanguage = (s: string) => hasWords(s) && !(s.trim() in NOT_LANGUAGE);

interface Source {
  file: string;
  sf: ts.SourceFile;
}

function sources(dir: string, filter: (f: string) => boolean): Source[] {
  return readdirSync(dir)
    .filter((f) => /\.tsx?$/.test(f) && filter(f))
    .map((f) => {
      const path = join(dir, f);
      return { file: relative(root, path), sf: ts.createSourceFile(f, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS) };
    });
}

const editorSources = () => sources(editorDir, (f) => !['messages.ts', 'i18n.ts'].includes(f));

/** The fixed strings an expression can be: 'a', x ? 'a' : 'b', (…), a ?? 'b'. Null when any branch is built at run time. */
function literals(e: ts.Expression | undefined): { fixed: string[]; built: boolean } {
  if (!e) return { fixed: [], built: false };
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return { fixed: [e.text], built: false };
  if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e)) return literals(e.expression);
  if (ts.isConditionalExpression(e)) {
    const a = literals(e.whenTrue);
    const b = literals(e.whenFalse);
    return { fixed: [...a.fixed, ...b.fixed], built: a.built || b.built };
  }
  if (ts.isBinaryExpression(e) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(e.operatorToken.kind)) {
    const b = literals(e.right);
    return { fixed: b.fixed, built: b.built };
  }
  if (ts.isTemplateExpression(e)) {
    const words = [e.head.text, ...e.templateSpans.map((s) => s.literal.text)].join(' ');
    return { fixed: [], built: hasWords(words) };
  }
  return { fixed: [], built: false };
}

const calleeName = (c: ts.CallExpression) => (ts.isIdentifier(c.expression) ? c.expression.text : ts.isPropertyAccessExpression(c.expression) ? c.expression.name.text : '');
const tagName = (n: ts.JsxAttribute) => {
  const el = n.parent.parent as ts.JsxOpeningLikeElement;
  return el.tagName.getText();
};
const line = (s: Source, n: ts.Node) => `${s.file}:${s.sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;

function walk(s: Source, visit: (n: ts.Node) => void) {
  const go = (n: ts.Node) => {
    visit(n);
    ts.forEachChild(n, go);
  };
  go(s.sf);
}

/** Every string the editor translates. */
export function collectKeys(): string[] {
  const out = new Set<string>();
  const add = (xs: string[]) => xs.forEach((x) => hasWords(x) && out.add(x));
  for (const s of editorSources()) {
    walk(s, (n) => {
      if (ts.isCallExpression(n) && TRANSLATE_FNS.has(calleeName(n))) add(literals(n.arguments[0]).fixed);
      if (ts.isJsxAttribute(n) && n.initializer) {
        const props = TRANSLATED_PROPS[tagName(n)];
        if (props?.includes(n.name.getText())) {
          const init = n.initializer;
          add(ts.isStringLiteral(init) ? [init.text] : ts.isJsxExpression(init) ? literals(init.expression).fixed : []);
        }
      }
      if (ts.isVariableDeclaration(n) && n.name.getText() in TRANSLATED_LISTS && n.initializer) {
        const props = TRANSLATED_LISTS[n.name.getText()];
        const scan = (m: ts.Node) => {
          if (ts.isPropertyAssignment(m) && props.includes(m.name.getText())) add(literals(m.initializer).fixed);
          ts.forEachChild(m, scan);
        };
        scan(n.initializer);
      }
      // Option lists: { value: 'x', label: 'Shown text' }
      if (ts.isPropertyAssignment(n) && OPTION_PROPS.has(n.name.getText())) add(literals(n.initializer).fixed);
      // Defaults of text props: emptyLabel = 'All items'
      if (ts.isParameter(n) || ts.isBindingElement(n)) {
        const name = n.name.getText();
        if (['emptyLabel', 'label', 'placeholder'].includes(name) && n.initializer) add(literals(n.initializer as ts.Expression).fixed);
      }
      // Label maps: const TAB_LABEL = { blocks: 'Blocks' }
      if (ts.isVariableDeclaration(n) && /_LABELS?$/.test(n.name.getText()) && n.initializer && ts.isObjectLiteralExpression(n.initializer))
        for (const p of n.initializer.properties)
          if (ts.isPropertyAssignment(p)) add(ts.isArrayLiteralExpression(p.initializer) ? p.initializer.elements.flatMap((e) => literals(e).fixed) : literals(p.initializer).fixed);
      // Lists translated one by one: (['Top', 'Right'] as const).map((x) => t(x))
      if (ts.isCallExpression(n) && calleeName(n) === 'map' && ts.isPropertyAccessExpression(n.expression)) {
        let arr: ts.Expression = n.expression.expression;
        while (ts.isParenthesizedExpression(arr) || ts.isAsExpression(arr)) arr = arr.expression;
        const fn = n.arguments[0];
        const param = fn && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) ? fn.parameters[0]?.name.getText() : undefined;
        if (ts.isArrayLiteralExpression(arr) && param && new RegExp(`\\b(t|tr)\\(\\s*${param}\\s*[,)]`).test(fn.getText())) add(arr.elements.flatMap((e) => literals(e).fixed));
      }
    });
  }
  // Core text the editor shows: check results, data problems, places in the design.
  for (const dir of ['src', 'src/quality', 'src/data', 'src/api']) {
    for (const s of sources(join(root, dir), () => true)) {
      const fns = textFns(s);
      walk(s, (n) => {
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && fns.has(n.expression.text)) add(literals(n.arguments[0]).fixed);
      });
    }
  }
  // Lists of labels kept as data, outside the editor files.
  for (const [, label] of [...CALENDARS, ...NUMBERINGS, ...DATE_PRESETS]) add([label]);
  add(Object.values(BLOCK_NAMES));
  // Client support notes: fixed sentences, translated where they are shown.
  for (const src of sources(join(root, 'src/compat'), () => true))
    walk(src, (n) => {
      if (ts.isPropertyAssignment(n) && ['feature', 'message'].includes(n.name.getText())) add(literals(n.initializer).fixed);
    });
  add(Object.values(CLIENTS).map((c) => c.split(' (')[0]));
  return [...out].filter((x) => !(x in NOT_LANGUAGE)).sort();
}

/** Text that reaches people without going through the translation lookup. */
export function findHardCoded(): string[] {
  const bad: string[] = [];
  const flag = (s: Source, n: ts.Node, why: string, what: string) => bad.push(`${line(s, n)}  ${why}: ${what.trim().slice(0, 90)}`);
  const checkValue = (s: Source, n: ts.Node, e: ts.Expression | undefined, why: string) => {
    const { fixed, built } = literals(e);
    if (built) flag(s, n, `${why} built from pieces (use one key with {placeholders})`, e!.getText());
    for (const x of fixed) if (isLanguage(x) && !isContent(s.sf.fileName, x)) flag(s, n, why, x);
  };
  for (const s of editorSources()) {
    walk(s, (n) => {
      if (ts.isJsxText(n) && isLanguage(n.text)) flag(s, n, 'JSX text', n.text);
      // {'Email'} or {x ? 'Email' : 'HTML'} shown as an element's content.
      if (ts.isJsxExpression(n) && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent))) checkValue(s, n, n.expression, 'JSX text');
      if (ts.isJsxAttribute(n) && n.initializer) {
        const tag = tagName(n);
        const prop = n.name.getText();
        const init = n.initializer;
        const expr = ts.isStringLiteral(init) ? init : ts.isJsxExpression(init) ? init.expression : undefined;
        if (/^[a-z]/.test(tag)) {
          if (DOM_TEXT_ATTRS.has(prop)) checkValue(s, n, expr, `<${tag} ${prop}>`);
        } else if (TRANSLATED_PROPS[tag]?.includes(prop)) {
          if (literals(expr).built) flag(s, n, `<${tag} ${prop}> built from pieces (use one key with {placeholders})`, expr!.getText());
          const translated = (e: ts.Expression | undefined): boolean =>
            !!e && ((ts.isCallExpression(e) && TRANSLATE_FNS.has(calleeName(e))) || (ts.isConditionalExpression(e) && (translated(e.whenTrue) || translated(e.whenFalse))) || (ts.isParenthesizedExpression(e) && translated(e.expression)));
          if (translated(expr)) flag(s, n, `<${tag} ${prop}> translates by itself; pass the English text, not t()`, expr!.getText());
        } else if (TEXT_PROPS.has(prop)) checkValue(s, n, expr, `<${tag} ${prop}> is not translated by ${tag}`);
      }
      if (ts.isCallExpression(n)) {
        const name = calleeName(n);
        if (TRANSLATE_FNS.has(name) && literals(n.arguments[0]).built) flag(s, n, 'translation key built from pieces (use {placeholders})', n.getText());
        if (['alert', 'confirm', 'prompt'].includes(name)) {
          const a = n.arguments[0];
          if (a && !(ts.isCallExpression(a) && TRANSLATE_FNS.has(calleeName(a)))) flag(s, n, `${name}() without t()`, n.getText());
        }
      }
      const inLabelMap = (p: ts.Node) => ts.isObjectLiteralExpression(p.parent) && ts.isVariableDeclaration(p.parent.parent) && /_LABELS?$/.test(p.parent.parent.name.getText());
      if (ts.isPropertyAssignment(n) && !inLabelMap(n)) {
        const prop = n.name.getText();
        if (OPTION_PROPS.has(prop) && literals(n.initializer).built) flag(s, n, `${prop}: built from pieces (use t() with {placeholders})`, n.getText());
        else if (!OPTION_PROPS.has(prop) && TEXT_PROPS.has(prop)) checkValue(s, n, n.initializer, `${prop}: not translated`);
      }
    });
  }
  // Core text must be one fixed template per message.
  for (const dir of ['src', 'src/quality', 'src/data', 'src/api']) {
    for (const s of sources(join(root, dir), () => true)) {
      const fns = textFns(s);
      walk(s, (n) => {
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && fns.has(n.expression.text) && literals(n.arguments[0]).built) flag(s, n, 'Text key built from pieces (use {placeholders})', n.getText());
      });
    }
  }
  return bad;
}
