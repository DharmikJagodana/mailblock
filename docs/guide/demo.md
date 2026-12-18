# How the demo is built

The [live demo](/demo/){target="_self"} is a small app made with mailblocks, the way your own app would use it. It runs entirely in your browser: there is no server and nothing you make leaves your computer.

## What it does

- **Templates.** Make as many as you like from a starter, a blank page or a copy of another. Open, duplicate, rename, export to JSON, import, and delete them.
- **Drafts and versions.** Every change is saved as a draft right away. **Save version** adds a version that never changes; **History** lists them, shows what changed and brings any one back.
- **Preview and download.** Preview on desktop and phone, in light, dark and inverted colours, in each language. **Download HTML** gives you the finished email to send or test in a real mail app.
- **Feature demos.** Twelve pages, each showing one feature with notes on what to try: languages and right to left, the editor in six languages, data and merge tags, repeating tables and cards, countdowns, themes, shared headers and footers, checks, your own blocks, dark mode and Unlayer import. Any of them can be saved to your templates.

## Where it stores things

Templates, versions, shared parts and themes live in a real SQLite database: [sql.js](https://sql.js.org) runs SQLite as WebAssembly in the page. After each change the database file is written to the browser's IndexedDB, so it is still there after a reload. Under **Database** you can download it as a `.sqlite` file and open it with any SQLite tool, load one back, or start over.

Your browser can clear this storage, for example in a private window or when you clear site data. Download the database to keep a copy.

## The stores, over SQLite

mailblock never stores anything itself. The demo plays the host app: it keeps templates, components and themes in its own SQLite database, gives the editor and the renderer read access (a `ComponentCatalog` and `ThemeCatalog`, see [Components and versions](/guide/components)), and saves through the editor's callbacks. Its store is about 150 lines, in [`demo/src/store.ts`](https://github.com/DharmikJagodana/mailblock/blob/main/demo/src/store.ts). The same tables work in Postgres or MySQL:

```sql
-- One row per template, component or theme.
CREATE TABLE items (kind TEXT, id TEXT, name TEXT, description TEXT, latest_version INTEGER, updated_at TEXT, PRIMARY KEY (kind, id));
-- Versions never change: a save inserts the next one.
CREATE TABLE versions (kind TEXT, item_id TEXT, version INTEGER, content TEXT, created_at TEXT, note TEXT, created_by TEXT, PRIMARY KEY (kind, item_id, version));
-- Tags such as "stable" or "live" point at one version.
CREATE TABLE tags (kind TEXT, item_id TEXT, tag TEXT, version INTEGER, PRIMARY KEY (kind, item_id, tag));
```

```ts
import { EmailEditor, HistoryPanel } from '@mailblock/core/editor';
import { versionPage } from '@mailblock/core/library';

const lib = sqliteLibrary(db); // the demo's own store; mailblock only reads from it

<EmailEditor value={design} onChange={saveDraft} components={lib} themes={lib} onSaveComponent={saveComponentTo(lib)} />;
<HistoryPanel source={{ list: async (page) => versionPage(await lib.listTemplateVersions(templateId), page), get: async (v) => (await lib.getTemplateVersion(templateId, v))?.design ?? null }} design={design} onClose={close} />;
```

## Run it yourself

```bash
git clone https://github.com/DharmikJagodana/mailblock
cd mailblock
npm install
npm run demo        # http://localhost:5174
npm run build:demo  # static files in demo/dist
```

The build is plain static files, so any static host works. On the docs site it is built with `DEMO_BASE=/mailblock/demo/`.
