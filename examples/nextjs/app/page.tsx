'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { TemplateInfo } from '@/lib/data/types';
import { apiUrl, listTemplates, mode } from '@/lib/client/catalogs';
import { localStorageKind, resetLocalData } from '@/lib/client/local';

/** The host's template list. Runs in the browser in both modes, so it also works as a static page. */
export default function Home() {
  const [list, setList] = useState<TemplateInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [where, setWhere] = useState('');

  const load = () => listTemplates().then(setList, (e) => setError(e instanceof Error ? e.message : String(e)));
  useEffect(() => {
    setWhere(mode === 'api' ? `the host API at ${apiUrl}` : `this browser's ${localStorageKind()}`);
    load();
  }, []);

  return (
    <main className="page">
      <h1>Templates</h1>
      <p className="muted" data-testid="storage">
        Everything here lives in {where || '…'}. mailblock only edits.
        {mode === 'local' && (
          <>
            {' '}
            <button className="link" onClick={() => resetLocalData().then(() => (setList(null), load()))}>Reset to the sample data</button>
          </>
        )}
      </p>
      {error && <p className="error">Couldn’t load templates: {error}</p>}
      {!list && !error && <p className="muted">Loading…</p>}
      <ul className="cards">
        {list?.map((t) => (
          <li key={t.id}>
            <Link href={`/edit?id=${encodeURIComponent(t.id)}`}>
              <strong>{t.name}</strong>
              <span>{t.description}</span>
              <span className="muted">
                v{t.latestVersion} · languages: main{t.languages?.length ? `, ${t.languages.join(', ')}` : ''}
                {Object.keys(t.tags).length ? ` · tags: ${Object.entries(t.tags).map(([k, v]) => `${k}→v${v}`).join(', ')}` : ''}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
