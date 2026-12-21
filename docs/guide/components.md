# Components and versions

A linked row stands for a central component and is resolved every time the email renders, so a change to the component reaches every template that follows it. mailblock stores nothing: your app keeps components in its own database or API and gives mailblock read access through a `ComponentCatalog` (`listComponents`, `getComponent`, `listComponentVersions`, `getComponentVersion`). Creating components and versions, tagging them and finding where they are used is your app's job.

- **Version specs** everywhere: `"latest"`, `3`, `"v3"`, or a tag your app sets such as `"stable"`. Each linked row says which one it wants, so switching a template to another version is one change.
- **Slots** mark what a template may override (a headline, an image, a link). Everything else stays central.

```ts
import { insertComponent, setComponentVersion, componentFromRows } from '@mailblock/core/api';

let d = insertComponent(design, { componentId: 'brand-footer', version: 'stable' }).design;
d = setComponentVersion(d, { rowId, version: 'latest' }).design;
const html = await renderEmail(d, { data, components: catalog }); // result.components lists the versions used

// Rows to store as a component in your system:
const content = componentFromRows(design, { rowIds: [footerRowId] });
```

| Module | Functions |
| --- | --- |
| `@mailblock/core/api` (pure) | `insertComponent`, `setComponentVersion`, `setComponentVersionEverywhere`, `setComponentOverrides`, `listComponentRefs`, `componentFromRows`, `linkRows`, `detachComponent`, `instantiate` |
| `@mailblock/core/library` (reads your catalog) | `resolveVersion`, `resolveDesign`, `getComponentAt`, `detachComponentRow` |
| `@mailblock/core/editor` (React) | `useComponents`, `useComponent`, `useComponentVersions`, `useComponentVersion`, `useAsync` |

In the editor, pass `components={catalog}`: the Rows tab lists components to insert as a link or a copy, linked rows show their version, and the panel picks the version, fills slots and detaches. Rows saved as a component take their language versions with them (`content.translations`), so a linked row renders in the reader's language, and the template keeps no copy. Pass `onSaveComponent` to offer "Save as central component": the editor hands your app the rows as a `SaveComponentRequest`, your app stores them and returns `{ componentId, version }`, and the editor links the rows. `onEditComponent` lets your app open a component for editing.

**Caching.** The editor wraps the catalogs you pass with `cachedComponents` / `cachedThemes` from `@mailblock/core/library`: each version is asked for once (versions never change), lists and component or theme info are kept for 30 seconds, and the same read running twice is shared. Use the same wrappers in your own code (`clear(id)` forgets one entry).
