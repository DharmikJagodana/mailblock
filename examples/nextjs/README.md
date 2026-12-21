# mailblock + Next.js sample

A small Next.js (App Router) app that uses the [mailblock](https://github.com/DharmikJagodana/mailblock) email editor the way a customer would. Its job is to exercise the host-side API before 0.3.0. What it found is in [FRICTION.md](./FRICTION.md).

## Run it

```bash
# from the repository root: build mailblock once
npm ci && npm run build

cd examples/nextjs
npm install
npm run dev          # http://localhost:3000
npm run reset-data   # start again from the seed data
```

`@mailblock/core` is linked from the repository root (`file:../..`), so the sample uses the `dist/` you just built, through the package's real `exports`. Run `npm run build` at the root again after changing mailblock. Outside this repository, use `"@mailblock/core": "^0.3.0"` once it's published.

## What it shows

| Host concern | Where |
| --- | --- |
| The host owns all data; mailblock stores nothing | `lib/server/store.ts` (a JSON file in `.data/`), `lib/server/seed.ts` |
| REST routes mailblock reads through | `app/api/templates`, `app/api/components`, `app/api/themes` |
| Catalogs, version source and component save over HTTP with `httpCatalog` | `lib/client/catalogs.ts` |
| `onSave` (Ctrl+S and the host's Save button), `onDirtyChange`, `onChange`, `onError` | `components/TemplateEditor.tsx` |
| Failed save (the "Fail next save" box) and two-tab conflicts (409 via `expected`, shown with `{ ok: false, message }`) | `TemplateEditor.tsx`, `app/api/templates/[id]/versions/route.ts` |
| Version history passed in (`versions`), 20 per page, cursor paging, compare any two, restore | `TemplateEditor.tsx`; `pageOf` in `store.ts` |
| Templates in several languages, `onLanguageChange` driving the host's badge, preview and server HTML | seed (welcome: en/de/ar, order: en/fr), `TemplateEditor.tsx` |
| Components and themes from catalogs, paged lists, new links pinned to `stable` | seed, `lib/server/paging.ts`, `TemplateEditor.tsx` |
| `onSaveComponent` writing a new component to the host store | `app/api/components/route.ts` |
| Server-side render on save and for sending, per language, with no editor | `lib/server/render.ts`, `GET /api/render?template=welcome&language=de` |

The **Events** button shows every callback as it fires, and counts the requests mailblock makes to the host API.

## Seed data

- **Welcome email:** 45 versions (so History has to page), German and Arabic from v30, a linked `brand-footer` component pinned to `stable`, and the `acme` theme pinned to `stable` (v1 navy; v2 teal is `latest`). v40 is tagged `live`.
- **Order shipped:** one version, English and French, no theme.
