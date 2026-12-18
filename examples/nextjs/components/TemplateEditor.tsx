'use client';

/**
 * The host app around mailblock's editor. Everything here is "host" code a
 * customer would write: the save button, the status line, the history
 * drawer, the error log. mailblock only edits and reports.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { EmailEditor, EmailPreview, HistoryPanel, type EditorChange, type EditorError, type EmailEditorHandle } from '@mailblock/core/editor';
import type { EmailDesign } from '@mailblock/core/schema';
import { ApiError, componentCatalog, onRequest, requestLog, saveComponent, saveTemplate, templateVersions, themeCatalog } from '@/lib/client/catalogs';

type SaveState = { kind: 'saved'; version: number } | { kind: 'saving' } | { kind: 'failed'; message: string } | { kind: 'conflict'; message: string };

interface LogLine {
  at: string;
  kind: 'change' | 'save' | 'error' | 'language' | 'dirty' | 'component';
  text: string;
}

export function TemplateEditor({ templateId, name, initialDesign, initialVersion }: { templateId: string; name: string; initialDesign: EmailDesign; initialVersion: number }) {
  const editor = useRef<EmailEditorHandle>(null);
  // `value` must keep the same identity: a new object would replace the design and clear undo.
  const [value] = useState(initialDesign);
  const [current, setCurrent] = useState(initialDesign);
  const [dirty, setDirty] = useState(false);
  const [language, setLanguage] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>({ kind: 'saved', version: initialVersion });
  const [panel, setPanel] = useState<'history' | 'preview' | 'log' | null>(null);
  const [historyKey, setHistoryKey] = useState(0);
  const [failNextSave, setFailNextSave] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const latestVersion = useRef(initialVersion);

  const push = useCallback((kind: LogLine['kind'], text: string) => {
    setLog((l) => [{ at: new Date().toLocaleTimeString(), kind, text }, ...l].slice(0, 80));
  }, []);

  // The History panel's source must be stable too, or it reloads on every render.
  const versions = useMemo(() => templateVersions(templateId), [templateId]);

  // --- onSave: Ctrl+S / Cmd+S in the editor, and our own Save button (ref.save()).
  const onSave = useCallback(
    async (design: EmailDesign) => {
      setSave({ kind: 'saving' });
      try {
        const r = await saveTemplate(templateId, design, { expected: latestVersion.current, simulateFailure: failNextSave });
        latestVersion.current = r.version;
        setSave({ kind: 'saved', version: r.version });
        setHistoryKey((k) => k + 1);
        push('save', `Saved as v${r.version}${r.warnings.length ? ` (${r.warnings.length} render warnings)` : ''}`);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          setSave({ kind: 'conflict', message: e.message });
          // Returning false keeps the email dirty without the editor's own "save failed" message.
          return false;
        }
        setSave({ kind: 'failed', message: e instanceof Error ? e.message : String(e) });
        throw e; // the editor shows its message and calls onError
      } finally {
        setFailNextSave(false);
      }
    },
    [templateId, failNextSave, push]
  );

  const onChange = useCallback(
    (design: EmailDesign, change: EditorChange) => {
      setCurrent(design);
      const what = change.changes.map((c) => c.summary).join('; ') || '(no listed changes)';
      push('change', `${change.source}${change.language ? ` [${change.language}]` : ''}: ${what}`);
    },
    [push]
  );

  const onDirtyChange = useCallback(
    (d: boolean) => {
      setDirty(d);
      push('dirty', d ? 'Unsaved changes' : 'Clean');
    },
    [push]
  );

  const onError = useCallback((e: EditorError) => push('error', `${e.source}: ${e.message}`), [push]);

  const onLanguageChange = useCallback(
    (l: string | null) => {
      setLanguage(l);
      push('language', `Canvas shows ${l ?? 'the main language'}`);
    },
    [push]
  );

  const onSaveComponent = useCallback(
    async (req: Parameters<typeof saveComponent>[0]) => {
      const r = await saveComponent(req);
      push('component', `Saved component ${r.componentId} v${r.version}${req.note ? ` (“${req.note}”)` : ''}`);
      return r;
    },
    [push]
  );

  // Leaving with unsaved changes: the browser prompt. (Next's App Router has no route-change guard.)
  useEffect(() => {
    if (!dirty) return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stop);
    return () => window.removeEventListener('beforeunload', stop);
  }, [dirty]);

  const status =
    save.kind === 'saving' ? 'Saving…'
    : save.kind === 'failed' ? `Save failed: ${save.message}`
    : save.kind === 'conflict' ? save.message
    : dirty ? `Unsaved changes (last saved v${save.version})`
    : `Saved as v${save.version}`;

  return (
    <div className="shell">
      <header className="bar">
        <a href="/" className="back" aria-label="Back to templates">←</a>
        <div className="title">
          <strong>{name}</strong>
          <span className={`status is-${save.kind}${dirty ? ' is-dirty' : ''}`} data-testid="status">{status}</span>
        </div>
        <span className="lang" data-testid="language">{language ? `Editing: ${language}` : 'Editing: main language'}</span>
        <label className="toggle">
          <input type="checkbox" checked={failNextSave} onChange={(e) => setFailNextSave(e.target.checked)} /> Fail next save
        </label>
        <button onClick={() => setPanel(panel === 'log' ? null : 'log')} className={panel === 'log' ? 'on' : ''}>Events</button>
        <button onClick={() => setPanel(panel === 'history' ? null : 'history')} className={panel === 'history' ? 'on' : ''}>History</button>
        <button onClick={() => setPanel('preview')}>Preview</button>
        <a className="btn" href={`/api/render?template=${templateId}&version=${save.kind === 'saved' ? save.version : latestVersion.current}${language ? `&language=${language}` : ''}`} target="_blank">Server HTML</a>
        <button className="primary" disabled={!dirty || save.kind === 'saving'} onClick={() => editor.current?.save()}>Save</button>
      </header>
      <div className="work">
        <EmailEditor
          ref={editor}
          value={value}
          onSave={onSave}
          onChange={onChange}
          onDirtyChange={onDirtyChange}
          onError={onError}
          onLanguageChange={onLanguageChange}
          components={componentCatalog}
          themes={themeCatalog}
          onSaveComponent={onSaveComponent}
          onEditComponent={(id, v) => push('component', `Host asked to edit ${id} v${v} (not built in this sample)`)}
          style={{ flex: 1, minWidth: 0 }}
        />
        {panel === 'history' && (
          <aside className="side mb-scope">
            <HistoryPanel
              source={versions}
              reloadKey={historyKey}
              pageSize={20}
              design={current}
              language={language}
              onSelect={(sel) => editor.current?.select(sel)}
              render={(d, o) => editor.current!.renderHtml(d, o)}
              onRestore={(v, d) => {
                const ed = editor.current!;
                const before = ed.getDesign();
                ed.setDesign(d);
                // Workaround (friction #4): setDesign counts the restored design as saved and
                // clears undo, so Save stays disabled. Marking the old design as "saved" makes
                // the restored one count as an unsaved change.
                ed.markSaved(before);
                push('change', `Restored v${v} (host called setDesign + markSaved(before))`);
              }}
              onClose={() => setPanel(null)}
            />
          </aside>
        )}
        {panel === 'log' && <EventLog log={log} />}
      </div>
      {panel === 'preview' && <EmailPreview design={current} language={language} components={componentCatalog} themes={themeCatalog} onClose={() => setPanel(null)} />}
    </div>
  );
}

function EventLog({ log }: { log: LogLine[] }) {
  const counts = useSyncExternalStore(onRequest, () => JSON.stringify([...requestLog]), () => '[]');
  return (
    <aside className="side log" data-testid="event-log">
      <h3>Callbacks</h3>
      <ol>
        {log.map((l, i) => (
          <li key={i} className={`k-${l.kind}`}>
            <time>{l.at}</time> <b>{l.kind}</b> {l.text}
          </li>
        ))}
      </ol>
      <h3>Requests to the host API</h3>
      <ul>
        {(JSON.parse(counts) as [string, number][]).map(([k, n]) => (
          <li key={k}>
            <code>{k}</code> × {n}
          </li>
        ))}
      </ul>
    </aside>
  );
}
