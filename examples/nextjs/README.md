# mailblock + Next.js sample

A small Next.js (App Router) app that uses the [mailblock](https://github.com/DharmikJagodana/mailblock) email editor the way a customer would. Its job is to exercise the host-side API before 0.3.0. What it found is in [FRICTION.md](./FRICTION.md).

## Run it

```bash
# from the repository root: build mailblock once
npm ci && npm run build

cd examples/nextjs
npm install
npm run dev          # local mode: data in your browser, http://localhost:3000
npm run dev:api      # API mode: data on the server in .data/db.json
npm run reset-data   # API mode: start again from the seed data
```

`@mailblock/core` is linked from the repository root (`file:../..`), so the sample uses the `dist/` you just built, through the package's real `exports`. Run `npm run build` at the root again after changing mailblock. Outside this repository, use `"@mailblock/core": "^0.3.0"` once it's published.

## Where the data lives

One setting decides it, `NEXT_PUBLIC_MAILBLOCK_API_URL`:

| | Set (e.g. `/api`, or another server's URL) | Not set |
| --- | --- | --- |
| Mode | **API**: every read and write is an HTTP call | **Local**: no server needed |
| Data | wherever that API keeps it. This app's own `/api` uses `.data/db.json` | the visitor's browser: IndexedDB, or localStorage where IndexedDB isn't available (`NEXT_PUBLIC_MAILBLOCK_STORAGE=localstorage` forces it) |
| Send HTML | rendered on the server (`render/node`) | rendered in the browser (`render/browser`) |

Both modes run the same host API code, `lib/data/api.ts` over `lib/data/store.ts`. On the server, Next serves it at `/api`. In local mode the browser calls it directly as the `fetch` that `httpCatalog` uses, so mailblock and the rest of the app can't tell the difference. Only the storage backend changes. A real app would swap `lib/server/store.ts` for its own database.

In local mode the template list has **Reset to the sample data**. Two tabs still get the 409 conflict, because every save re-reads the stored copy under a Web Lock.

## Static build (GitHub Pages)

```bash
npm run build:static                              # → out/, local mode
BASE_PATH=/mailblock/nextjs npm run build:static  # when served from a sub-folder
```

The static build leaves out the `/api` route (it's named `route.api.ts`, and `next.config.ts` only counts that extension when there is a server). The editor page is `/edit?id=…` rather than `/templates/[id]`, so it is one static file. The docs workflow publishes this build at `https://dharmikjagodana.github.io/mailblock/nextjs/`. Set `NEXT_PUBLIC_MAILBLOCK_API_URL` at build time to point a static build at a real API instead.

## What it shows

| Host concern | Where |
| --- | --- |
| The host owns all data; mailblock stores nothing | `lib/data/store.ts` (one store, two backends: `lib/server/store.ts` file, `lib/client/local.ts` IndexedDB/localStorage), `lib/data/seed.ts` |
| The REST API mailblock reads through | `lib/data/api.ts`, mounted by `app/api/[...path]/route.api.ts` |
| Catalogs, version source and component save with `httpCatalog`, over the network or in the browser | `lib/client/catalogs.ts` |
| `onSave` (Ctrl+S and the host's Save button), `onDirtyChange`, `onChange`, `onError` | `components/TemplateEditor.tsx` |
| Failed save (the "Fail next save" box) and two-tab conflicts (409 via `expected`, shown with `{ ok: false, message }`) | `TemplateEditor.tsx`, `POST /templates/:id/versions` in `api.ts` |
| Version history passed in (`versions`), 20 per page, cursor paging, compare any two, restore | `TemplateEditor.tsx`; `pageOf` in `store.ts` |
| Templates in several languages, `onLanguageChange` driving the host's badge, preview and send HTML | seed (welcome: en/de/ar, order: en/fr), `TemplateEditor.tsx` |
| Components and themes from catalogs, paged lists, new links pinned to `stable` | seed, `listPage` in `api.ts`, `TemplateEditor.tsx` |
| `onSaveComponent` writing a new component to the host store | `POST /components` in `api.ts` |
| Render on save and for sending, per language, with no editor | `renderAllLanguages` and `GET /render?template=welcome&language=de` in `api.ts` |

The **Events** button shows every callback as it fires, and counts the requests mailblock makes to the host API (in local mode, to the in-browser API).

## Seed data

- **Welcome email:** 45 versions (so History has to page), German and Arabic from v30, a linked `brand-footer` component pinned to `stable`, and the `acme` theme pinned to `stable` (v1 navy; v2 teal is `latest`). v40 is tagged `live`.
- **Order shipped:** one version, English and French, no theme.
