# Getting started

mailblocks has two packages:

| Package | What it is |
| --- | --- |
| [`@mailblocks/core`](https://www.npmjs.com/package/@mailblocks/core) | The design format, editor, renderer, themes, components, quality and client checks. |
| [`@mailblocks/mcp`](/mcp) | An MCP server so Claude, Cursor or any MCP client can design and render emails. |

## Install

```bash
npm install @mailblocks/core
# the editor also needs React 18 or 19
npm install react react-dom
```

## Build an email in code

```ts
import { createDesign, addRow, setContent } from '@mailblocks/core/api';
import { renderJson } from '@mailblocks/core/render/node';

let { design } = createDesign();
design = addRow(design, {
  row: {
    variant: 'hero',
    blocks: [[
      { type: 'heading', props: { html: 'Welcome, {{item.name}}' } },
      { type: 'text', props: { html: '<p>Your account is ready.</p>' } },
      { type: 'button', props: { text: 'Open your dashboard', href: 'https://app.example.com' } },
    ]],
  },
}).design;
design = setContent(design, { content: { 'email.subject': 'Welcome to Acme', 'email.preheader': 'Here is how to start' } }).design;

const r = await renderJson({ design, data: { item: { name: 'Sam' } } });
console.log(r.subject, r.sizeKb, r.html);
```

## Add the editor to your app

```tsx
import { EmailEditor } from '@mailblocks/core/editor';
import '@mailblocks/core/editor/styles.css';

<EmailEditor value={design} onChange={save} />
```

See [The editor](/guide/editor) for every prop.

## Where to go next

- [Functional API](/guide/api): every change as a pure function.
- [Rendering](/guide/rendering): JSON in, HTML out, email client support and content for AI.
- [Themes](/guide/themes) and [Components and versions](/guide/components).
- [Data](/guide/data): fields, repeaters and conditions.
- [MCP server](/mcp): let an AI assistant do all of the above.
