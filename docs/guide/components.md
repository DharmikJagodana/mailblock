# Components and versions

A linked row stands for a central component and is resolved every time the email renders, so a change to the component reaches every template that follows it. mailblocks stores nothing: you implement `ComponentStore` and `TemplateStore` over your own database or API (`createMemoryLibrary()` is a reference implementation).

- **Versions are immutable.** Saving creates the next version (1, 2, 3...).
- **Version specs** everywhere: `"latest"`, `3`, `"v3"`, or a tag you set such as `"stable"` or `"black-friday"`. Each linked row says which one it wants, so switching a template to another version is one change.
- **Slots** mark what a template may override (a headline, an image, a link). Everything else stays central.
- **Templates are versioned the same way**, with their own tags (e.g. `"production"`).

```ts
import { insertComponent, setComponentVersion } from '@mailblocks/core/api';
import { saveRowsAsComponent, tagComponentVersion, loadTemplate, findComponentUsages } from '@mailblocks/core/library';

await saveRowsAsComponent(store, design, { rowIds: [footerRowId], componentId: 'brand-footer', name: 'Brand footer', link: true });
await tagComponentVersion(store, 'brand-footer', 'stable', 'v1');
let d = insertComponent(design, { componentId: 'brand-footer', version: 'stable' }).design;
d = setComponentVersion(d, { rowId, version: 'latest' }).design;

const html = await renderEmail(d, { data, components: store });      // result.components lists the versions used
const { design: ready } = await loadTemplate(store, store, 'welcome', 'production');
const usages = await findComponentUsages(store, store, 'brand-footer'); // which templates use it, and at which version
```

| Module | Functions |
| --- | --- |
| `@mailblocks/core/api` (pure) | `insertComponent`, `setComponentVersion`, `setComponentVersionEverywhere`, `setComponentOverrides`, `listComponentRefs`, `componentFromRows`, `linkRows`, `detachComponent`, `instantiate` |
| `@mailblocks/core/library` (your store) | `resolveVersion`, `resolveDesign`, `getComponentAt`, `getTemplateAt`, `publishComponent`, `saveRowsAsComponent`, `tagComponentVersion`, `tagTemplateVersion`, `saveTemplate`, `loadTemplate`, `findComponentUsages`, `detachComponentRow`, `createMemoryLibrary` |
| `@mailblocks/core/editor` (React) | `useComponents`, `useComponent`, `useComponentVersions`, `useComponentVersion`, `useTemplates`, `useTemplate`, `useTemplateVersions`, `useTemplateVersion`, `useAsync` |

In the editor, pass `components={store}`: the Rows tab lists components to insert as a link or a copy, linked rows show their version, and the panel picks the version, fills slots, detaches, or saves rows as a new component or a new version. `onEditComponent` lets your app open a component for editing.
