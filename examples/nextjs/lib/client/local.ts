/**
 * Local mode: no server at all. The host's store lives in this browser
 * (IndexedDB, or localStorage where IndexedDB isn't available) and the host
 * API from lib/data/api.ts runs right here, as the `fetch` the rest of the
 * app uses. Each visitor gets their own seeded copy.
 *
 * NEXT_PUBLIC_MAILBLOCK_STORAGE=localstorage picks localStorage on purpose.
 */
import { renderEmailInBrowser } from '@mailblock/core/render/browser';
import { createApi } from '../data/api';
import { createStore } from '../data/store';
import type { Db, DbBackend } from '../data/types';

const NAME = 'mailblock-nextjs-sample';
/** The path the local API answers on. Nothing is ever sent to it over the network. */
export const LOCAL_BASE = '/local-api';

export type StorageKind = 'IndexedDB' | 'localStorage';

/** Writes from two tabs don't interleave: the Web Locks API where there is one. */
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? (locks.request(NAME, fn) as Promise<T>) : fn();
}

function indexedDbBackend(): DbBackend {
  let opened: Promise<IDBDatabase> | null = null;
  const open = () =>
    (opened ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => {
        // Let a reset (here or in another tab) delete the database: close, and reopen on next use.
        req.result.onversionchange = () => {
          req.result.close();
          opened = null;
        };
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    }));
  const run = <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
    open().then(
      (db) =>
        new Promise<T>((resolve, reject) => {
          const t = db.transaction('kv', mode);
          const req = fn(t.objectStore('kv'));
          t.oncomplete = () => resolve(req.result);
          t.onerror = t.onabort = () => reject(t.error ?? req.error);
        })
    );
  return {
    read: () => run('readonly', (s) => s.get('db')).then((v) => (v as Db | undefined) ?? null),
    write: (db) => run('readwrite', (s) => s.put(db, 'db')).then(() => undefined),
    exclusive,
  };
}

function localStorageBackend(): DbBackend {
  return {
    async read() {
      const raw = localStorage.getItem(NAME);
      return raw ? (JSON.parse(raw) as Db) : null;
    },
    async write(db) {
      localStorage.setItem(NAME, JSON.stringify(db));
    },
    exclusive,
  };
}

function pick(): { kind: StorageKind; backend: DbBackend } {
  const wanted = process.env.NEXT_PUBLIC_MAILBLOCK_STORAGE?.toLowerCase();
  if (wanted !== 'localstorage' && typeof indexedDB !== 'undefined') return { kind: 'IndexedDB', backend: indexedDbBackend() };
  return { kind: 'localStorage', backend: localStorageBackend() };
}

let local: { kind: StorageKind; api: ReturnType<typeof createApi> } | null = null;
function get() {
  if (!local) {
    const { kind, backend } = pick();
    local = { kind, api: createApi(createStore(backend), renderEmailInBrowser) };
  }
  return local;
}

export const localStorageKind = (): StorageKind => get().kind;

/** A fetch that answers from the in-browser API instead of the network. */
export const localFetch: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.origin);
  return get().api(new Request(url, input instanceof Request ? input : init), LOCAL_BASE);
};

/** Drop everything this browser stored; the next read seeds it again. */
export async function resetLocalData() {
  localStorage.removeItem(NAME);
  await new Promise<void>((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve();
    const req = indexedDB.deleteDatabase(NAME);
    req.onsuccess = req.onerror = () => resolve();
  });
  local = null;
}
