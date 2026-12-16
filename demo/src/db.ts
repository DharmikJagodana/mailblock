/**
 * A real SQLite database (sql.js, SQLite compiled to WebAssembly) that lives in
 * the browser. After each change the whole database file is written to
 * IndexedDB, so it survives reloads, and it can be downloaded as a .sqlite file
 * and opened with any SQLite tool.
 */
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

const IDB_NAME = 'mailblocks-demo';
const IDB_STORE = 'files';
const IDB_KEY = 'library.sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS items (
  kind TEXT NOT NULL CHECK (kind IN ('template', 'component', 'theme')),
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  latest_version INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (kind, id)
);
CREATE TABLE IF NOT EXISTS versions (
  kind TEXT NOT NULL,
  item_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  note TEXT,
  created_by TEXT,
  PRIMARY KEY (kind, item_id, version)
);
CREATE TABLE IF NOT EXISTS tags (
  kind TEXT NOT NULL,
  item_id TEXT NOT NULL,
  tag TEXT NOT NULL,
  version INTEGER NOT NULL,
  PRIMARY KEY (kind, item_id, tag)
);
CREATE TABLE IF NOT EXISTS drafts (
  template_id TEXT PRIMARY KEY,
  design TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS thumbnails (
  template_id TEXT PRIMARY KEY,
  html TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readFile(): Promise<Uint8Array | null> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(IDB_STORE).objectStore(IDB_STORE).get(IDB_KEY);
    req.onsuccess = () => resolve(req.result ? new Uint8Array(req.result) : null);
    req.onerror = () => reject(req.error);
  });
}

async function writeFile(bytes: Uint8Array | null): Promise<void> {
  const db = await idb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    if (bytes) tx.objectStore(IDB_STORE).put(bytes, IDB_KEY);
    else tx.objectStore(IDB_STORE).delete(IDB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export type Row = Record<string, SqlValue>;

export interface LocalDb {
  /** Rows of a SELECT. */
  all<T = Row>(sql: string, params?: SqlValue[]): T[];
  one<T = Row>(sql: string, params?: SqlValue[]): T | null;
  /** INSERT, UPDATE, DELETE: saved to the browser shortly after. */
  run(sql: string, params?: SqlValue[]): void;
  /** Several writes that land together or not at all. */
  transaction<T>(fn: () => T): T;
  /** The database file, for download. */
  export(): Uint8Array;
  /** Replace everything with a downloaded file. */
  import(bytes: Uint8Array): Promise<void>;
  /** Empty the database (the app seeds it again). */
  reset(): Promise<void>;
  /** Resolves once the latest change is written to the browser. */
  flush(): Promise<void>;
  /** Size of the database file in bytes. */
  size(): number;
}

export async function openLocalDb(): Promise<LocalDb> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  let db: Database = new SQL.Database((await readFile().catch(() => null)) ?? undefined);
  db.exec(SCHEMA);

  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: Promise<void> = Promise.resolve();
  const save = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      pending = writeFile(db.export());
    }, 250);
  };
  let depth = 0;

  const api: LocalDb = {
    all<T>(sql: string, params: SqlValue[] = []) {
      const st = db.prepare(sql);
      try {
        st.bind(params);
        const out: T[] = [];
        while (st.step()) out.push(st.getAsObject() as T);
        return out;
      } finally {
        st.free();
      }
    },
    one<T>(sql: string, params: SqlValue[] = []) {
      return api.all<T>(sql, params)[0] ?? null;
    },
    run(sql, params = []) {
      db.run(sql, params);
      if (!depth) save();
    },
    transaction(fn) {
      if (depth) return fn();
      depth++;
      db.exec('BEGIN');
      try {
        const out = fn();
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      } finally {
        depth--;
        save();
      }
    },
    export: () => db.export(),
    async import(bytes) {
      const next = new SQL.Database(bytes);
      next.exec(SCHEMA);
      db.close();
      db = next;
      await writeFile(db.export());
    },
    async reset() {
      db.close();
      db = new SQL.Database();
      db.exec(SCHEMA);
      await writeFile(null);
    },
    async flush() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        pending = writeFile(db.export());
      }
      await pending;
    },
    size: () => db.export().byteLength,
  };
  addEventListener('pagehide', () => void api.flush());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void api.flush());
  return api;
}
