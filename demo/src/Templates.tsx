import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_STARTERS } from '../../src/editor';
import { renderEmailInBrowser } from '../../src/render/browser';
import type { EmailDesign } from '../../src/schema/types';
import type { LocalDb } from './db';
import { seed, starterDesign, stressStarter } from './seed';
import { download, relativeTime, RENDERERS, sampleData, slug } from './shared';
import type { Library, TemplateInfo } from './store';
import { Modal } from './ui';

/** The design to show for a template: the draft being edited, else the latest version. */
export async function currentDesign(lib: Library, id: string): Promise<EmailDesign | null> {
  const draft = lib.getDraft(id);
  if (draft) return draft;
  const t = await lib.getTemplate(id);
  return t ? ((await lib.getTemplateVersion(id, t.latestVersion))?.design ?? null) : null;
}

/** A small live picture of the email, rendered once and kept in the database. */
function Thumbnail({ lib, id, stamp }: { lib: Library; id: string; stamp: string }) {
  const [html, setHtml] = useState(() => lib.getThumbnail(id));
  useEffect(() => {
    if (html) return;
    let live = true;
    queue = queue.then(async () => {
      const d = await currentDesign(lib, id);
      if (!d || !live) return;
      const r = await renderEmailInBrowser(d, { data: sampleData, components: lib, themes: lib, customBlocks: RENDERERS });
      lib.saveThumbnail(id, r.html);
      if (live) setHtml(r.html);
    });
    return () => {
      live = false;
    };
  }, [id, stamp, html]);
  return (
    <div className="d-thumb" aria-hidden="true">
      {html ? <iframe title="" tabIndex={-1} srcDoc={html} sandbox="" loading="lazy" /> : <div className="d-thumb-wait" />}
    </div>
  );
}
let queue: Promise<void> = Promise.resolve();

const STARTERS = [
  { id: 'blank', name: 'Blank', description: 'Start from an empty email and pick a layout.' },
  ...DEFAULT_STARTERS.map((s) => ({ id: s.id, name: s.name, description: s.description ?? '' })),
  { id: 'quote', name: 'Copy of “Quote with live data”', description: 'The full demo: data, tables, countdown, languages.' },
  { id: 'stress', name: 'Stress test: every block', description: 'The hardest case: all 15 blocks, repeats, conditions and phone-only rows.' },
];

export function TemplatesPage({ lib, db, go, notify }: { lib: Library; db: LocalDb; go: (path: string) => void; notify: (t: string) => void }) {
  const [items, setItems] = useState<TemplateInfo[]>([]);
  const [q, setQ] = useState('');
  const [dialog, setDialog] = useState<null | { kind: 'new' } | { kind: 'rename' | 'delete'; item: TemplateInfo } | { kind: 'reset' }>(null);
  const [counts, setCounts] = useState(lib.counts());
  const [size, setSize] = useState(0);
  const fileJson = useRef<HTMLInputElement>(null);
  const fileDb = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    setItems(await lib.listTemplates());
    setCounts(lib.counts());
    setSize(db.size());
  };
  useEffect(() => {
    void refresh();
  }, []);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? items.filter((t) => `${t.name} ${t.description ?? ''}`.toLowerCase().includes(s)) : items;
  }, [items, q]);

  const uniqueId = (name: string) => {
    const base = slug(name);
    let id = base;
    for (let n = 2; items.some((t) => t.id === id); n++) id = `${base}-${n}`;
    return id;
  };

  const create = async (name: string, design: EmailDesign, note: string, description?: string) => {
    const id = uniqueId(name);
    await lib.createTemplateVersion(id, design, { name, description, note, createdBy: 'You' });
    await lib.flush();
    return id;
  };

  const duplicate = async (t: TemplateInfo) => {
    const d = await currentDesign(lib, t.id);
    if (!d) return;
    await create(`${t.name} (copy)`, d, `Copied from ${t.name}`, t.description);
    notify(`Made a copy of ${t.name}.`);
    await refresh();
  };

  const exportJson = async (t: TemplateInfo) => {
    const d = await currentDesign(lib, t.id);
    if (d) download(`${t.id}.json`, JSON.stringify({ name: t.name, design: d }, null, 2), 'application/json');
  };

  const importJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      const design: EmailDesign = parsed.design ?? parsed;
      if (!Array.isArray(design?.rows)) throw new Error('no rows');
      const id = await create(parsed.name ?? file.name.replace(/\.json$/i, ''), design, 'Imported from a file');
      notify('Imported. Opening it now.');
      go(`/templates/${id}`);
    } catch {
      notify('That file isn’t a mailblocks design (JSON with rows).');
    }
  };

  const loadDb = async (file: File) => {
    try {
      await db.import(new Uint8Array(await file.arrayBuffer()));
      notify('Database loaded.');
      await refresh();
    } catch {
      notify('That file isn’t a SQLite database.');
    }
  };

  return (
    <main className="d-page">
      <section className="d-intro">
        <div>
          <p className="d-eyebrow">Live demo</p>
          <h1>Your email templates</h1>
          <p className="d-lead">
            Make as many templates as you like. Everything is kept in a real <strong>SQLite database inside this browser</strong>, so it is still here when you come back, and nothing is sent anywhere.
          </p>
        </div>
        <dl className="d-stats">
          <div>
            <dt>Templates</dt>
            <dd>{counts.templates}</dd>
          </div>
          <div>
            <dt>Saved versions</dt>
            <dd>{counts.versions}</dd>
          </div>
          <div>
            <dt>Shared parts</dt>
            <dd>{counts.components}</dd>
          </div>
          <div>
            <dt>Database</dt>
            <dd>{size ? `${Math.max(1, Math.round(size / 1024))} KB` : '…'}</dd>
          </div>
        </dl>
      </section>

      <div className="d-toolbar">
        <button type="button" className="d-btn is-primary" onClick={() => setDialog({ kind: 'new' })}>
          + New template
        </button>
        <input className="d-search" type="search" placeholder="Search templates" aria-label="Search templates" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="d-grow" />
        <button type="button" className="d-btn" onClick={() => fileJson.current?.click()}>
          Import JSON
        </button>
        <details className="d-more">
          <summary className="d-btn">Database</summary>
          <div className="d-more-menu">
            <button type="button" onClick={() => download('mailblocks-demo.sqlite', db.export(), 'application/vnd.sqlite3')}>
              Download as .sqlite
            </button>
            <button type="button" onClick={() => fileDb.current?.click()}>
              Load a .sqlite file…
            </button>
            <button type="button" className="is-danger" onClick={() => setDialog({ kind: 'reset' })}>
              Start over…
            </button>
          </div>
        </details>
        <input ref={fileJson} type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
        <input ref={fileDb} type="file" accept=".sqlite,.db,.sqlite3" hidden onChange={(e) => e.target.files?.[0] && loadDb(e.target.files[0])} />
      </div>

      {shown.length === 0 ? (
        <p className="d-empty">{q ? `No templates match “${q}”.` : 'No templates yet. Make one to start.'}</p>
      ) : (
        <ul className="d-grid">
          {shown.map((t) => (
            <li key={t.id} className="d-card">
              <a href={`#/templates/${t.id}`} className="d-card-link" aria-label={`Open ${t.name}`}>
                <Thumbnail lib={lib} id={t.id} stamp={t.updatedAt ?? ''} />
              </a>
              <div className="d-card-body">
                <h3>
                  <a href={`#/templates/${t.id}`}>{t.name}</a>
                </h3>
                {t.description && <p className="d-muted">{t.description}</p>}
                <p className="d-meta">
                  v{t.latestVersion}
                  {t.tags.live ? ` · live: v${t.tags.live}` : ''} · edited {relativeTime(t.updatedAt ?? '')}
                  {lib.hasUnsavedChanges(t.id) && <span className="d-badge">Draft</span>}
                </p>
              </div>
              <div className="d-card-actions">
                <button type="button" onClick={() => duplicate(t)}>Duplicate</button>
                <button type="button" onClick={() => setDialog({ kind: 'rename', item: t })}>Rename</button>
                <button type="button" onClick={() => exportJson(t)}>Export</button>
                <button type="button" className="is-danger d-del" aria-label={`Delete ${t.name}`} title="Delete" onClick={() => setDialog({ kind: 'delete', item: t })}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" /></svg>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {dialog?.kind === 'new' && (
        <NewTemplate
          onClose={() => setDialog(null)}
          onCreate={async (name, starter) => {
            const design = starter === 'quote' ? await currentDesign(lib, 'quote') : starter === 'stress' ? stressStarter() : starterDesign(starter === 'blank' ? null : starter);
            const id = await create(name, design ?? starterDesign(null), starter === 'blank' ? 'Blank email' : 'Created from a starter');
            go(`/templates/${id}`);
          }}
        />
      )}
      {dialog?.kind === 'rename' && (
        <Rename
          item={dialog.item}
          onClose={() => setDialog(null)}
          onSave={async (name, description) => {
            lib.renameTemplate(dialog.item.id, name, description);
            await lib.flush();
            setDialog(null);
            await refresh();
          }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <Modal
          title={`Delete “${dialog.item.name}”?`}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button type="button" className="d-btn" onClick={() => setDialog(null)}>Cancel</button>
              <button
                type="button"
                className="d-btn is-danger"
                onClick={async () => {
                  lib.deleteTemplate(dialog.item.id);
                  await lib.flush();
                  setDialog(null);
                  notify(`Deleted ${dialog.item.name}.`);
                  await refresh();
                }}
              >
                Delete template
              </button>
            </>
          }
        >
          <p>Its {dialog.item.latestVersion} saved {dialog.item.latestVersion === 1 ? 'version goes' : 'versions go'} too. Export it first if you might want it back.</p>
        </Modal>
      )}
      {dialog?.kind === 'reset' && (
        <Modal
          title="Start over?"
          onClose={() => setDialog(null)}
          footer={
            <>
              <button type="button" className="d-btn" onClick={() => setDialog(null)}>Cancel</button>
              <button
                type="button"
                className="d-btn is-danger"
                onClick={async () => {
                  await db.reset();
                  await seed(lib);
                  setDialog(null);
                  notify('The demo is back to how it started.');
                  await refresh();
                }}
              >
                Delete everything and reload the samples
              </button>
            </>
          }
        >
          <p>This deletes every template, version and shared part in this browser’s database, then adds the sample templates again. Download the database first to keep a copy.</p>
        </Modal>
      )}
    </main>
  );
}

function NewTemplate({ onClose, onCreate }: { onClose: () => void; onCreate: (name: string, starter: string) => void }) {
  const [name, setName] = useState('');
  const [starter, setStarter] = useState('blank');
  const pick = STARTERS.find((s) => s.id === starter)!;
  const submit = () => onCreate(name.trim() || (starter === 'blank' ? 'Untitled email' : pick.name.replace(/^Copy of “|”$/g, '')), starter);
  return (
    <Modal
      title="New template"
      wide
      onClose={onClose}
      footer={
        <>
          <button type="button" className="d-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="d-btn is-primary" onClick={submit}>Create and open</button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), submit())}>
        <label className="d-field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={starter === 'blank' ? 'Untitled email' : pick.name} />
        </label>
        <fieldset className="d-starters">
          <legend>Start from</legend>
          {STARTERS.map((s) => (
            <label key={s.id} className={`d-starter${starter === s.id ? ' is-on' : ''}`}>
              <input type="radio" name="starter" value={s.id} checked={starter === s.id} onChange={() => setStarter(s.id)} />
              <strong>{s.name}</strong>
              <span>{s.description}</span>
            </label>
          ))}
        </fieldset>
      </form>
    </Modal>
  );
}

function Rename({ item, onClose, onSave }: { item: TemplateInfo; onClose: () => void; onSave: (name: string, description: string) => void }) {
  const [name, setName] = useState(item.name);
  const [description, setDescription] = useState(item.description ?? '');
  const ok = name.trim().length > 0;
  return (
    <Modal
      title="Rename template"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="d-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="d-btn is-primary" disabled={!ok} onClick={() => onSave(name.trim(), description.trim())}>Save</button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), ok && onSave(name.trim(), description.trim()))}>
        <label className="d-field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="d-field">
          <span>Description</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this email is for" />
        </label>
      </form>
    </Modal>
  );
}
