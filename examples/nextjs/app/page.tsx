import Link from 'next/link';
import { templates } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

/** Server component: reads the host's store directly, no API round trip. */
export default async function Home() {
  const list = await templates.list();
  return (
    <main className="page">
      <h1>Templates</h1>
      <p className="muted">Everything here lives in this app's own store (<code>.data/db.json</code>). mailblock only edits.</p>
      <ul className="cards">
        {list.map((t) => (
          <li key={t.id}>
            <Link href={`/templates/${t.id}`}>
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
