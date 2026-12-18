import { notFound } from 'next/navigation';
import { templates } from '@/lib/server/store';
import { TemplateEditor } from '@/components/TemplateEditor';

export const dynamic = 'force-dynamic';

/**
 * Server component: loads the latest version from the host's store and hands
 * it to the client editor. The design crosses the server/client boundary as
 * plain JSON props.
 */
export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const info = await templates.get(id);
  const latest = info && (await templates.version(id, 'latest'));
  if (!info || !latest) notFound();
  return <TemplateEditor templateId={id} name={info.name} initialDesign={latest.design} initialVersion={latest.version} />;
}
