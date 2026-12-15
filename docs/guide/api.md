# Functional API

Every change to a design is a small, pure function in `@mailblocks/core/api`. Each takes `(design, input)`, returns `{ design }` (plus `id` when it creates something), never mutates its input, and throws a `MailblocksError` with a `code` and a readable message on bad input. The editor, an MCP server, a REST API or a script can all call the same functions.

```ts
import { createDesign, addRow, addBlock, updateBlock, createGroup } from '@mailblocks/core/api';

let { design } = createDesign({ body: { backgroundColor: '#f4f4f4' } });
const header = addRow(design, { row: { blocks: [[{ type: 'heading', props: { html: 'Hi {{item.name}}' } }]] } });
design = header.design;
const card = addRow(design, { row: { columns: [1, 2], name: 'Product' } });
design = createGroup(card.design, { rowIds: [card.id], repeat: { source: { kind: 'children' }, limit: 0, moreText: '' } }).design;
```

| Area | Functions |
| --- | --- |
| Design | `createDesign`, `assertValidDesign`, `updateBody`, `getOutline` |
| Rows | `getRow`, `addRow`, `removeRow`, `replaceRow`, `updateRow`, `moveRow`, `duplicateRow` |
| Columns | `getColumn`, `addColumn`, `removeColumn`, `replaceColumn`, `updateColumn`, `setColumnWidths`, `moveColumn` |
| Blocks | `getBlock`, `listBlocks`, `addBlock`, `removeBlock`, `replaceBlock`, `updateBlock`, `moveBlock`, `duplicateBlock`, `blockDefaults` |
| Groups | `createGroup`, `updateGroup`, `ungroup`, `removeGroup`, `setRowGroup` |

Positions are final indexes: `0`, `'start'`, `'end'` (default), `{ before: id }` or `{ after: id }`. Props are partial and merged over the type's defaults.

**For tools and AI.** The same functions are listed in `OPERATIONS` with snake_case names and Zod input schemas. `runOperation(name, design, input)` validates untrusted input and never throws; `applyOperations(design, steps)` runs a batch all-or-nothing, where `"$1"`, `"$2"` refer to ids created by earlier steps; `operationToolDefs()` returns name, description and JSON Schema for each operation, ready for MCP or function calling. Zod schemas for every block, row, column and the design are exported from `@mailblocks/core/schema` (`validateDesign`, `BlockPropsSchemas`, `DesignSchema`).
