/**
 * Server mode: the host's store in a JSON file under .data/, and the host API
 * over it. A real app would give createStore a backend over Postgres,
 * DynamoDB, etc. (or query its tables directly).
 *
 * Server-only. app/api/[...path] is the only caller.
 */
import 'server-only';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderEmail } from '@mailblock/core/render/node';
import { createApi } from '../data/api';
import { createStore } from '../data/store';
import type { Db, DbBackend } from '../data/types';

const DIR = join(process.cwd(), '.data');
const FILE = join(DIR, 'db.json');

const fileBackend: DbBackend = {
  async read() {
    return existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as Db) : null;
  },
  async write(db) {
    mkdirSync(DIR, { recursive: true });
    const tmp = `${FILE}.tmp`;
    writeFileSync(tmp, JSON.stringify(db));
    renameSync(tmp, FILE);
  },
};

export const store = createStore(fileBackend);
export const api = createApi(store, renderEmail);
