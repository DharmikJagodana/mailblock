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

**Paging.** `listComponents`, `listThemes`, `listComponentVersions` and `listThemeVersions` get a `{ cursor, limit }` request and may return one page, `{ items, next }`, or everything as an array. The Components tab shows "Load more", the version pickers ask for the newest 50 (tags and "latest" come from `getComponent` / `getTheme`), and the theme picker loads every page. `listPage(all, request)` pages a full list for a store with no paging of its own; `asPage` and `allPages` read either shape.

## Over HTTP: `httpCatalog`

When the editor runs in a browser and your data is on your server, `httpCatalog` from `@mailblock/core/library` gives you all of it over a small REST API, with plain `fetch` (no React needed):

```ts
import { httpCatalog } from '@mailblock/core/library';

const api = httpCatalog({ baseUrl: '/api/email', headers: async () => ({ authorization: `Bearer ${await token()}` }) });

<EmailEditor components={api.components} themes={api.themes} versions={api.versions(templateId)} onSaveComponent={api.saveComponent} … />
```

Your API answers these (`limit` and `cursor` are optional; return an array to ignore them):

| Request | Answer |
| --- | --- |
| `GET /components?cursor=&limit=` | `ComponentInfo[]` or `{ items, next }` |
| `GET /components/:id` | `ComponentInfo`, or 404 |
| `GET /components/:id/versions?cursor=&limit=` | `VersionInfo[]` or `{ items, next }`, newest first |
| `GET /components/:id/versions/:version` | `ComponentVersion`, or 404 |
| `POST /components` with a `SaveComponentRequest` | `{ componentId, version }` |
| `GET /themes…` | the same four reads, with `ThemeInfo` and `ThemeVersion` |
| `GET /templates/:id/versions?cursor=&limit=` | `{ items, next }` or `VersionInfo[]` |
| `GET /templates/:id/versions/:version` | the `EmailDesign` saved as that version, or 404 |

Any other error status throws, using `{ "error": "…" }` from the body as the message. `examples/nextjs` implements this API once (`lib/data/api.ts`) and runs it either as a Next.js route or inside the browser over IndexedDB, by passing its own `fetch`. The docs site publishes the browser version at [/mailblock/nextjs/](https://dharmikjagodana.github.io/mailblock/nextjs/).
