import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import type { LocalDb } from '../demo/src/db';
import { sqliteLibrary } from '../demo/src/store';
import { createDesign } from '../src/schema/defaults';

/** The demo's SQLite store, run on sql.js in Node: the same rules as the in-memory library. */
async function memoryDb(): Promise<LocalDb> {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  const schema = (await import('node:fs')).readFileSync(new URL('../demo/src/db.ts', import.meta.url), 'utf8').match(/const SCHEMA = `([\s\S]*?)`;/)![1];
  db.exec(schema);
  const all = <T>(sql: string, params: never[] = []) => {
    const st = db.prepare(sql);
    st.bind(params);
    const out: T[] = [];
    while (st.step()) out.push(st.getAsObject() as T);
    st.free();
    return out;
  };
  return {
    all,
    one: (sql, params) => all(sql, params as never[])[0] ?? null,
    run: (sql, params = []) => void db.run(sql, params),
    transaction: (fn) => fn(),
    export: () => db.export(),
    import: async () => {},
    reset: async () => {},
    flush: async () => {},
    size: () => db.export().byteLength,
  } as LocalDb;
}

describe('demo SQLite store', () => {
  it('keeps versions, tags, drafts and deletes like any template store', async () => {
    let t = 0;
    const lib = sqliteLibrary(await memoryDb(), () => new Date(Date.UTC(2026, 11, 15, 12, 0, t++)).toISOString());
    const d = createDesign();
    await expect(lib.createTemplateVersion('welcome', d, {})).rejects.toThrow(/give it a name/);
    await lib.createTemplateVersion('welcome', d, { name: 'Welcome', note: 'First' });
    const v2 = await lib.createTemplateVersion('welcome', { ...d, meta: { subject: 'Hi' } }, { note: 'Subject' });
    expect(v2.version).toBe(2);
    await lib.setTemplateTag('welcome', 'live', 1);
    expect(await lib.getTemplate('welcome')).toMatchObject({ name: 'Welcome', latestVersion: 2, tags: { live: 1 } });
    expect((await lib.listTemplateVersions('welcome')).map((v) => [v.version, v.tags])).toEqual([
      [2, ['latest']],
      [1, ['live']],
    ]);
    expect((await lib.getTemplateVersion('welcome', 2))!.design.meta).toEqual({ subject: 'Hi' });

    expect(lib.hasUnsavedChanges('welcome')).toBe(false);
    lib.saveDraft('welcome', { ...d, meta: { subject: 'Draft' } });
    expect(lib.hasUnsavedChanges('welcome')).toBe(true);
    expect(lib.getDraft('welcome')!.meta).toEqual({ subject: 'Draft' });

    await lib.createComponentVersion('header', { rows: [], slots: [] }, { name: 'Header' });
    await lib.createThemeVersion('acme', { name: 'Acme' } as never, { name: 'Acme' });
    expect(lib.counts()).toEqual({ templates: 1, versions: 2, components: 1, themes: 1 });

    lib.deleteTemplate('welcome');
    expect(await lib.getTemplate('welcome')).toBeNull();
    expect(lib.getDraft('welcome')).toBeNull();
    expect(lib.counts().templates).toBe(0);
  });
});
