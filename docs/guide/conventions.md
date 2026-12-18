# Code conventions

mailblock keeps three things in one place each, so a name, a type or a sentence is never defined twice. `npm test` fails when code breaks one of these rules (`test/central.test.ts`, `test/strings.test.ts` and `test/ui-text.test.ts`).

## Types live in `src/types`

Every `interface` and `type` is declared in `src/types`, one file per area:

| File | What it holds |
| --- | --- |
| `design.ts` | The design: body, rows, columns, blocks, conditions, changes between versions |
| `data.ts` | Items, field values, data schema, locales, the data contract |
| `editor.ts` | `EmailEditorProps`, callbacks, `EmailEditorHandle`, config, version history |
| `library.ts` | `ComponentCatalog`, `ThemeCatalog`, versions, `SaveComponentRequest` |
| `theme.ts` | Theme tokens, surfaces and elements |
| `render.ts` | `RenderOptions`, `RenderResult`, the render request |
| `api.ts` | Design functions: inputs, results, outlines, operations |
| `translations.ts` | Language versions and translation status |
| `quality.ts`, `compat.ts` | Quality issues and email client support |
| `send.ts`, `importers.ts`, `text.ts` | HTML utilities, the Unlayer importer, translatable text |
| `internal.ts` | Types used only inside mailblock. Not exported from the package |
| `enums.ts` | Every fixed set of strings (see below) |

Code imports types with `import type { … } from '../types'`. Each package entry point (`@mailblock/core`, `/editor`, `/schema`…) re-exports the types for its area, so hosts can import from the entry point they already use.

## Fixed sets of strings are enums in `src/types/enums.ts`

A value that can only be one of a few strings (block types, directions, devices, issue levels, error codes, icons…) is an enum: a plain object plus a type of the same name.

```ts
export const Direction = { Ltr: 'ltr', Rtl: 'rtl' } as const;
export type Direction = (typeof Direction)[keyof typeof Direction];
```

- In code, write the member: `block.type === BlockType.Button`, `throw new MailblocksError(ErrorCode.NotFound, …)`.
- In types, use the enum's type: `direction?: Direction`. For one value, `typeof NodeKind.Row`.
- For zod, `z.enum(enumValues(Direction))`.
- Designs stay plain JSON: `BlockType.Button` is the string `'button'`, so hosts can keep writing strings.
- Never write a union of string literals (`'ltr' | 'rtl'`) outside `enums.ts`. Unions of property names inside `Pick`, `Omit`, `Extract` or `Record` are fine.
- Strings that belong to the platform stay as the platform spells them: DOM attributes, CSS values, `Intl` options, keyboard keys, `typeof` checks, and other editors' formats in importers.

### Finding hard-coded strings

```bash
npm run strings       # list every hard-coded string that should be an enum member
npm run strings:fix   # rewrite them, then list what is left
```

The checker (`scripts/check-strings.ts`) uses the TypeScript type checker, so it knows what each spot expects:

- A string where the code expects an enum, like `type === 'button'`, `{ dir: 'rtl' }`, `case 'error':` or `createBlock('heading')`. It suggests `BlockType.Button`, `Direction.Rtl` and so on.
- An enum member where the code expects some other string, like `role={RepeaterLayout.List}`. The value matches, but the name is wrong, so it suggests the plain string.

## Messages live in `src/catalog`

Every sentence mailblock reports from code without the editor's translator is in the catalog:

- `ErrorText`: messages thrown with `MailblocksError` (and other errors).
- `WarningText`: warnings in render results, imports and checks.
- `ChangeText`: the sentences describing changes between versions.

Each entry is a function that takes the values it names:

```ts
throw new MailblocksError(ErrorCode.NotFound, ErrorText.noRow(rowId));
warnings.push(WarningText.noVariant(name));
```

Editor interface text is different: it goes through the translator (`t('Close')`), and every string is collected into `src/editor/messages.ts` and the locale files. `test/messages.test.ts` keeps that catalog complete.

## Adding something new

1. A new type goes in the `src/types` file for its area (or `internal.ts` if only mailblock uses it).
2. A new set of allowed strings goes in `enums.ts`, with a one-line comment.
3. A new error or warning goes in `ErrorText` or `WarningText`.
4. Run `npm test`. The checks name any file and line that breaks the rules. `npm run strings:fix` fixes hard-coded enum strings for you.
