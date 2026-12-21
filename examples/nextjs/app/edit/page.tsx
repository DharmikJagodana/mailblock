'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import type { EmailDesign } from '@mailblock/core/schema';
import type { TemplateInfo } from '@/lib/data/types';
import { loadTemplate } from '@/lib/client/catalogs';
import { TemplateEditor } from '@/components/TemplateEditor';

/**
 * /edit?id=welcome. A query string rather than /templates/[id], so the page
 * also works as one static file (GitHub Pages can't route unknown ids).
 */
export default function EditPage() {
  return (
    <Suspense fallback={<p className="page muted">Loading…</p>}>
      <Edit />
    </Suspense>
  );
}

function Edit() {
  const id = useSearchParams().get('id') ?? '';
  const [state, setState] = useState<{ info: TemplateInfo; design: EmailDesign } | null | 'loading' | Error>('loading');
  useEffect(() => {
    setState('loading');
    loadTemplate(id).then(setState, (e) => setState(e instanceof Error ? e : new Error(String(e))));
  }, [id]);

  if (state === 'loading') return <p className="page muted">Loading…</p>;
  if (state === null || state instanceof Error)
    return (
      <main className="page">
        <p className="error">{state ? `Couldn’t load "${id}": ${state.message}` : `No template "${id}".`}</p>
        <Link href="/">Back to templates</Link>
      </main>
    );
  return <TemplateEditor key={id} templateId={id} name={state.info.name} initialDesign={state.design} initialVersion={state.info.latestVersion} />;
}
