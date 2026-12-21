# Friction found building the Next.js sample (mailblock PR 38, before 0.3.0)

**Status:** items 1, 2, 3, 4, 8, 9, 12 and 13 are fixed in the same pull request as this sample (marked **Fixed**). The rest are API and design questions still open for 0.3.0.

Built against PR 38 (`a27da68`). The findings come from installing the `npm pack` tarball, the way a customer gets the package; the sample in this folder now links the repository's own build instead. Next.js 16.5.3, React 19.3. Every item below was reproduced in the running app with Playwright unless it says "from reading the code".

## Bugs

1. **Fixed:** the save shortcut now listens in the capture phase. **Ctrl+S / Cmd+S did nothing while typing in a text or heading block.** `RichText` calls `e.stopPropagation()` in its `onKeyDown`, and the save shortcut listens on `window`, so it never sees the key. No `onSave` call, and `preventDefault` isn't called, so a real browser opens "Save page as". After Escape (block selected, not typing) Ctrl+S works. The comment at `EmailEditor.tsx:596` says it should work while typing. Most people press Ctrl+S right after typing, so this is the main save path.
   Repro: open a template, click a heading twice, type, press Ctrl+S. No POST is sent.

2. **Fixed:** `componentFromRows` copies the rows' translations into the component (`content.translations`), rendering and the canvas use them for the reader's language, `linkRows` keeps the row id and drops the template's copies, and the toast is gone. **"Save as central component" silently dropped the rows' translations.** The welcome email had German and Arabic text for the hero heading, text and button. After saving the hero row as a component (linked), German readers get English. The translation keys still sit in `design.translations.de.content`, but point at block ids that are now only inside the component. The Languages panel still says "1 of 1 done, everything translated", and the Check panel doesn't warn. The new component has no slots (the UI has no way to add any), so there's no way to translate that text per template at all.
   Also in the same flow: a "Block deleted / Undo" toast appears, and `onChange` reports it as "Row 1 added; Row 1 removed" rather than "Row 1 linked to Welcome hero".

3. **Fixed:** new `ref.restore(design)` applies it as an undoable, unsaved edit; the sample uses it. **Restore from `HistoryPanel` outside the editor couldn't be saved or undone.** The host's `onRestore` can only call `ref.setDesign(d)`, which clears undo and counts the restored design as saved. Save stays disabled, leaving the page loses the restore, and the panel's own text ("You can undo it straight after") is wrong here. The sample works around it with `const before = ref.getDesign(); ref.setDesign(d); ref.markSaved(before)`. Undo is still lost.
   Suggest: `ref.restore(design)` (an undoable edit), or `setDesign(d, { asEdit: true })`, or let `HistoryPanel` restore through the editor itself when it has the editor's ref.

## Host API friction

4. **Fixed:** the editor wraps the catalogs in `cachedComponents` / `cachedThemes` (exported from `/library`). Opening now makes 6 calls, and typing none. **The editor re-fetched catalog data on every edit.** Opening the welcome email made 11 catalog calls (the same `getComponent('brand-footer')` 4 times). Typing a few characters into the heading made 13 more: `getComponent` and `getComponentVersion` for the linked footer on every keystroke. Over HTTP that's a request storm. Versions are immutable, so mailblock could cache `getComponentVersion` / `getThemeVersion` by `(id, version)` and dedupe in-flight calls. Otherwise ship a `cachedCatalog(catalog)` helper and say in the docs that hosts must cache.

5. **`value` looks controlled but isn't.** A new object identity replaces the design and clears undo. In Next.js this is easy to hit by accident: `router.refresh()` after a save, a server action's revalidation, or React Query refetching all pass a fresh `value` and wipe the user's undo history. The sample freezes it in `useState`. Suggest renaming it `defaultValue` (or `initialDesign`), or only resetting when a `designKey` prop changes.

6. **No HTTP adapter, and the reference store isn't in the package.** `ComponentCatalog` and `ThemeCatalog` need 4 methods each, plus 2 for `VersionSource`, so the host writes 10 routes and 10 fetch wrappers (`lib/client/catalogs.ts`, `app/api/*`). `createMemoryLibrary`, `templateVersions` and `saveComponentTo` live in `examples/hostStore.ts` and aren't published, so customers can't import them. Suggest shipping `httpCatalog(baseUrl)` / `httpVersions(url)` with a documented REST shape. That one change also does most of the work for other frameworks and the plain-JS embed (see below).

7. **Paging is only for template versions.** `VersionSource.list` pages with `{ cursor, limit }`, but `listComponentVersions` / `listThemeVersions` (and `listComponents` / `listThemes`) still return whole arrays. A big component library will hit the same problem history had.

8. **Fixed (the guard):** `save()` while a save is running returns that save's result. The conflict message path is still open. **`onSave` had no in-flight guard and no conflict path** (from reading the code). Pressing Ctrl+S twice quickly calls `onSave` twice. The sample sends `expected: latestVersion`, and the server answers 409 for the second save. Then the only choices are to throw (the editor says "Couldn't save the email", which is misleading for a conflict) or return `false` (no message at all). Suggest ignoring save while one is running, and letting `onSave` return `{ ok: false, message }`.

9. **Fixed:** `importJson` now reports a non-design and unusable `rows` / `body` in `issues`. **`importJson` wasn't a validator, but read like one.** `importJson({})` and `importJson({ rows: 'x', body: 5 })` both return an empty design with `issues: []` and `warnings: []`. A server that "validates" an incoming design with it would overwrite a template with a blank email. `assertValidDesign` from `/api` does reject them. The docs should point server code at `assertValidDesign`, or `importJson` should report what it threw away.

10. **The theme picker always links `version: 'latest'`.** The host can't make new picks default to `stable` (or any tag), so a template picks up every theme change as soon as it's saved.

11. **`HistoryPanel` and `EmailPreview` outside the editor need setup the editor already has.** They need an `mb-scope` wrapper, and the catalogs passed again (`components`, `themes`). `render` has to be threaded through the ref. The panel also has a fixed width that doesn't fill the host's side column. If the editor took `versions={source}` and drew History itself (as it does Languages and Check), most of this would go away.

12. **Fixed:** the side that lacks the language says "No de version; main language shown". **Side-by-side compare didn't say when a language is missing.** Comparing v29 (no German) with v30 while German is on the canvas shows v29 in English with no note.

## Next.js specifics

13. **Fixed:** the build adds `"use client"` to the editor entry only. **No `"use client"` in `dist/editor/index.js`.** The editor entry has to be imported from a file of yours marked `'use client'`. That's normal for React component libraries, but adding the directive (a tsup `banner`) lets people use `<EmailEditor>` straight from a client boundary in any RSC framework.

14. **Bundle size.** The editor page loads 1.06 MB of JS (325 KB over the wire, measured in the production build). The editor sits in one 607 KB chunk (191 KB gzipped), and `mjml-browser` is inside it, loaded up front. It's only needed for preview, history compare and export. Loading the renderer lazily (a dynamic `import()` inside mailblock) should take a large part of that chunk off first load; I didn't measure the exact split.

15. **What worked with no friction:** SSR of the client component (no hydration warnings in dev or prod), `@mailblock/core/render/node` in route handlers with no `serverExternalPackages` or other config, the pure `/api` and `/schema` functions on the server, cursor paging and two-version compare, `onLanguageChange` driving the host's badge, preview language and server render, `onDirtyChange` for the Save button and `beforeunload`, `onError` for failed saves, and `onSaveComponent` writing to the host store.

## What will make other frameworks and a plain-JS embed harder

- **Everything is React props plus a ref.** Vue, Svelte, Angular and plain JS need a `mount(el, options) → handle` entry that takes the same callbacks and returns the same handle. Build that once in mailblock (`@mailblock/core/embed`) rather than per framework, and the framework samples become thin wrappers around it.
- **`value` identity semantics (#5)** fit Vue and Svelte worse than React: reactive proxies hand over new objects all the time. The embed API should be `defaultValue` plus `setDesign`.
- **Catalogs are functions (#6).** Fine in-page, but they can't go through an iframe or `postMessage` embed. An `http` catalog option (a base URL plus the documented REST shape) works everywhere, including a script-tag embed on a page with no build step.
- **`HistoryPanel` and `EmailPreview` are separate React components (#11).** A plain-JS host can't render them. Either the embed exposes them as their own `mount` calls, or the editor takes `versions` and draws History itself.
- **React is bundled in.** A script-tag build must ship React and ReactDOM (about 60 KB gzipped more), plus the global `styles.css` and the `mb-scope` class. Two React copies on a page that already has React is a risk; worth a separate "no React bundled" build.
- **SSR-first frameworks (Nuxt, SvelteKit, Remix, Astro)** all need a client-only island. The `"use client"` directive (#13) and a lazy renderer (#14) help every one of them.
