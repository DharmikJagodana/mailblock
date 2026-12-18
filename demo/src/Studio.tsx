/** The editor screen: a template from the database, or a feature demo. */
import type { EmailDesign } from '../../src/types';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { saveComponentTo, templateVersions } from '../../examples/hostStore';
import { EmailEditor, EmailPreview, HistoryPanel, type EditorConfig, type EmailEditorHandle, type SavedRow } from '../../src/editor';
import { renderEmailInBrowser } from '../../src/render/browser';
import { FEATURES, type FeatureSetup } from './features';
import { CUSTOM_BLOCKS, RENDERERS, download, editorSample, extraTags, FONTS, sampleData, slug, uploadImage, dealSchema } from './shared';
import type { Library } from './store';
import { currentDesign } from './Templates';
import { Modal } from './ui';
import { EditorPanel } from "../../src/types/enums";

interface ShellProps {
  lib: Library;
  design: EmailDesign;
  setup?: FeatureSetup;
  config?: EditorConfig;
  onChange?: (d: EmailDesign) => void;
  bar: React.ReactNode;
  side?: React.ReactNode;
  panel: 'history' | 'preview' | null;
  setPanel: (p: 'history' | 'preview' | null) => void;
  editor: React.RefObject<EmailEditorHandle>;
  history?: React.ReactNode;
}

function savedRowsStore(lib: Library) {
  const read = (): SavedRow[] => JSON.parse(lib.getMeta('saved-rows') ?? '[]');
  return { read, write: (rows: SavedRow[]) => lib.setMeta('saved-rows', JSON.stringify(rows)) };
}

function Shell({ lib, design, setup, config, onChange, bar, side, panel, setPanel, editor, history }: ShellProps) {
  const [current, setCurrent] = useState(design);
  // The subject belongs to the app, not the editor: kept here and saved with the design.
  const subject = useRef(String(design.meta?.subject ?? ''));
  const now = useRef(design);
  const update = (d: EmailDesign) => {
    const next = { ...d, meta: { ...(d.meta ?? {}), subject: subject.current } };
    now.current = next;
    setCurrent(next);
    onChange?.(next);
  };
  const rows = useMemo(() => savedRowsStore(lib), [lib]);
  const [saved, setSaved] = useState<SavedRow[]>(rows.read);
  const data = setup?.data === undefined ? sampleData : setup.data;
  const schema = setup?.schema === undefined ? dealSchema : setup.schema;
  const sample = useMemo(() => {
    if (!data) return undefined;
    const { locale: _l, timezone: _z, ...rest } = data;
    return rest;
  }, [data]);
  useEffect(() => {
    const ed = editor.current;
    if (!ed) return;
    if (setup?.language) ed.setLanguage(setup.language);
    if (setup?.open === EditorPanel.Check) ed.openCheck();
    if (setup?.open === EditorPanel.Languages) ed.openLanguages();
    if (setup?.open === EditorPanel.Data) ed.openData();
    if (setup?.open === 'preview') setPanel('preview');
  }, []);
  return (
    <div className="d-studio">
      {bar}
      <div className="d-studio-main">
        {side}
        <EmailEditor
          ref={editor}
          value={design}
          onChange={update}
          subject={subject.current}
          onSubjectChange={(s) => {
            subject.current = s;
            update(now.current);
          }}
          dataSchema={schema}
          sampleData={sample ?? editorSample}
          mergeTags={extraTags}
          onUploadImage={uploadImage}
          components={lib}
          onSaveComponent={saveComponentTo(lib)}
          themes={lib}
          customBlocks={CUSTOM_BLOCKS}
          fonts={FONTS}
          config={config}
          savedRows={saved}
          onSaveRow={(row) => {
            const next = [...saved.filter((x) => x.id !== row.id), { ...row, id: `${row.id}-${Date.now()}` }];
            setSaved(next);
            rows.write(next);
          }}
          style={{ flex: 1, minWidth: 0 }}
        />
        {panel === 'history' && history}
      </div>
      {panel === 'preview' && (
        <EmailPreview design={current} data={data ?? undefined} language={setup?.previewLanguage} colorScheme={setup?.previewScheme} customBlocks={RENDERERS} components={lib} themes={lib} config={config} onClose={() => setPanel(null)} />
      )}
    </div>
  );
}

async function downloadHtml(lib: Library, d: EmailDesign, name: string, data = sampleData) {
  const r = await renderEmailInBrowser(d, { data, components: lib, themes: lib, customBlocks: RENDERERS });
  download(`${slug(name)}.html`, r.html, 'text/html');
}

export function TemplatePage({ lib, id, go, notify }: { lib: Library; id: string; go: (p: string) => void; notify: (t: string) => void }) {
  const [state, setState] = useState<null | { design: EmailDesign; name: string; latest: number }>(null);
  const [missing, setMissing] = useState(false);
  const [panel, setPanel] = useState<'history' | 'preview' | null>(null);
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const editor = useRef<EmailEditorHandle>(null);
  const latest = useRef<EmailDesign | null>(null);

  useEffect(() => {
    (async () => {
      const t = await lib.getTemplate(id);
      const d = t && (await currentDesign(lib, id));
      if (!t || !d) return setMissing(true);
      latest.current = d;
      setState({ design: d, name: t.name, latest: t.latestVersion });
      setStatus(lib.hasUnsavedChanges(id) ? 'Draft saved in your browser' : `Saved as v${t.latestVersion}`);
    })();
  }, [id]);

  if (missing)
    return (
      <main className="d-page">
        <p className="d-empty">
          This template isn’t in your browser’s database. <a href="#/">Back to your templates</a>
        </p>
      </main>
    );
  if (!state) return <div className="d-loading">Opening…</div>;

  const saveVersion = async (note: string) => {
    const d = latest.current!;
    const v = await lib.createTemplateVersion(id, d, { note: note || undefined, createdBy: 'You' });
    lib.saveDraft(id, d);
    await lib.flush();
    setState((s) => s && { ...s, latest: v.version });
    setStatus(`Saved as v${v.version}`);
    setSaving(false);
    notify(`Saved version ${v.version}.`);
  };

  return (
    <>
      <Shell
        lib={lib}
        design={state.design}
        editor={editor}
        panel={panel}
        setPanel={setPanel}
        onChange={(d) => {
          latest.current = d;
          lib.saveDraft(id, d);
          setStatus('Draft saved in your browser');
        }}
        bar={
          <header className="d-bar">
            <a className="d-back" href="#/" aria-label="Back to templates">←</a>
            <div className="d-bar-title">
              <strong>{state.name}</strong>
              <span>{status}</span>
            </div>
            <span className="d-grow" />
            <button type="button" className={`d-btn is-ghost${panel === 'history' ? ' is-on' : ''}`} onClick={() => setPanel(panel === 'history' ? null : 'history')}>
              History
            </button>
            <button type="button" className="d-btn is-ghost d-wide" onClick={() => downloadHtml(lib, latest.current!, state.name)}>
              Download HTML
            </button>
            <button type="button" className="d-btn" onClick={() => setPanel('preview')}>
              Preview
            </button>
            <button type="button" className="d-btn is-primary" onClick={() => setSaving(true)}>
              Save<span className="d-wide"> version</span>
            </button>
          </header>
        }
        history={
          <aside className="d-side mb-scope">
            <HistoryPanel
              source={templateVersions(lib, id)}
              design={latest.current ?? state.design}
              onSelect={(sel) => editor.current?.select(sel)}
              onClose={() => setPanel(null)}
              render={(d, opts) => renderEmailInBrowser(d, { components: lib, themes: lib, customBlocks: RENDERERS, ...opts })}
              onRestore={(v, d) => {
                editor.current?.setDesign(d);
                setStatus(`Restored v${v} as a draft`);
              }}
            />
          </aside>
        }
      />
      {saving && <SaveVersion next={state.latest + 1} onClose={() => setSaving(false)} onSave={saveVersion} />}
    </>
  );
}

function SaveVersion({ next, onClose, onSave }: { next: number; onClose: () => void; onSave: (note: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <Modal
      title={`Save version ${next}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="d-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="d-btn is-primary" onClick={() => onSave(note.trim())}>Save version</button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), onSave(note.trim()))}>
        <p className="d-muted">Versions never change once saved. History lists them, shows what changed and can bring any one back.</p>
        <label className="d-field">
          <span>What changed (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. New hero image" />
        </label>
      </form>
    </Modal>
  );
}

const UI_LOCALES: [string, string][] = [
  ['auto', 'Browser'],
  ['en', 'English'],
  ['de', 'Deutsch'],
  ['fr', 'Français'],
  ['es', 'Español'],
  ['ar', 'العربية'],
  ['he', 'עברית'],
];

export function FeaturePage({ lib, slug: featureSlug, go, notify }: { lib: Library; slug: string; go: (p: string) => void; notify: (t: string) => void }) {
  const feature = FEATURES.find((f) => f.slug === featureSlug);
  const [setup, setSetup] = useState<FeatureSetup | null>(null);
  const [panel, setPanel] = useState<'history' | 'preview' | null>(null);
  const [notes, setNotes] = useState(() => matchMedia('(min-width: 900px)').matches);
  const [uiLocale, setUiLocale] = useState('auto');
  const editor = useRef<EmailEditorHandle>(null);
  const latest = useRef<EmailDesign | null>(null);

  useEffect(() => {
    if (!feature) return;
    setSetup(null);
    feature.build(lib).then((s) => {
      latest.current = s.design;
      setSetup(s);
      setUiLocale(s.uiLocale && s.uiLocale !== 'pick' ? s.uiLocale : 'auto');
    });
  }, [featureSlug]);

  const config = useMemo<EditorConfig>(() => ({ locale: uiLocale === 'auto' ? undefined : uiLocale }), [uiLocale]);

  if (!feature)
    return (
      <main className="d-page">
        <p className="d-empty">
          No demo by that name. <a href="#/features">See all feature demos</a>
        </p>
      </main>
    );
  if (!setup) return <div className="d-loading">Building the demo…</div>;

  const copy = async () => {
    const d = latest.current!;
    const items = await lib.listTemplates();
    let id = slug(feature.title);
    for (let n = 2; items.some((t) => t.id === id); n++) id = `${slug(feature.title)}-${n}`;
    await lib.createTemplateVersion(id, d, { name: feature.title, description: feature.summary, note: 'Saved from a feature demo', createdBy: 'You' });
    await lib.flush();
    notify('Saved to your templates. Opening it now.');
    go(`/templates/${id}`);
  };

  const i = FEATURES.indexOf(feature);
  const next = FEATURES[(i + 1) % FEATURES.length];

  return (
    <Shell
      key={`${featureSlug}-${uiLocale}`}
      lib={lib}
      design={latest.current ?? setup.design}
      setup={setup}
      config={config}
      editor={editor}
      panel={panel}
      setPanel={setPanel}
      onChange={(d) => (latest.current = d)}
      bar={
        <header className="d-bar">
          <a className="d-back" href="#/features" aria-label="All feature demos">←</a>
          <div className="d-bar-title">
            <strong>{feature.title}</strong>
            <span>Feature demo · changes are not saved</span>
          </div>
          <span className="d-grow" />
          <button type="button" className={`d-btn is-ghost${notes ? ' is-on' : ''}`} aria-expanded={notes} onClick={() => setNotes(!notes)}>
            What to try
          </button>
          <button type="button" className="d-btn is-ghost d-wide" onClick={() => downloadHtml(lib, latest.current!, feature.title, setup.data ?? sampleData)}>
            Download HTML
          </button>
          <button type="button" className="d-btn" onClick={() => setPanel('preview')}>
            Preview
          </button>
          <button type="button" className="d-btn is-primary" onClick={copy}>
            Save<span className="d-wide"> to my templates</span>
          </button>
        </header>
      }
      side={
        notes && (
          <aside className="d-notes" aria-label="What to try">
            <p className="d-eyebrow">{feature.tag}</p>
            <h1>{feature.title}</h1>
            <p>{feature.summary}</p>
            {setup.uiLocale === 'pick' && (
              <div className="d-locales" role="group" aria-label="Editor language">
                {UI_LOCALES.map(([code, label]) => (
                  <button key={code} type="button" lang={code === 'auto' ? undefined : code} className={uiLocale === code ? 'is-on' : ''} aria-pressed={uiLocale === code} onClick={() => setUiLocale(code)}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            <h2>Try this</h2>
            <ol>
              {feature.tryThis.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
            <p className="d-notes-links">
              <a href={`${import.meta.env.VITE_DOCS_URL ?? '../'}${feature.docs}`} target="_blank" rel="noreferrer">
                Read the guide ↗
              </a>
              <a href={`#/features/${next.slug}`}>Next: {next.title} →</a>
            </p>
          </aside>
        )
      }
    />
  );
}
