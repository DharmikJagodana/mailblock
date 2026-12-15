import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CustomBlockDef, EmailEditor, EmailEditorHandle, FontOption, SavedRow, templateVersions } from '../src/editor';
import { createDesign } from '../src/schema/defaults';
import '../src/editor/styles.css';
import type { EmailDesign } from '../src/schema/types';
import { dealSchema, renderData } from '../test/fixtures/deal';
import { demoDesign } from './demo';
import { demoLibrary } from './library';

const KEY = 'mailblocks-playground-design-v3';

/** Example plugin block: a promo code box. */
const CUSTOM_BLOCKS: CustomBlockDef[] = [
  {
    kind: 'promo-code',
    label: 'Promo code',
    icon: '🏷',
    defaults: { title: 'Your discount code', code: 'WELCOME10', note: 'Valid until {{item.close_date}}', color: '#3b5bdb' },
    fields: [
      { key: 'title', label: 'Title', kind: 'text' },
      { key: 'code', label: 'Code', kind: 'text' },
      { key: 'note', label: 'Note', kind: 'text', hint: 'Merge tags work here' },
      { key: 'color', label: 'Colour', kind: 'color' },
    ],
    toHtml: (v, ctx) =>
      `<div style="border:2px dashed ${ctx.resolve(v.color)};border-radius:8px;padding:16px;text-align:center;">` +
      `<div style="font-size:13px;color:#6b7280;">${ctx.resolve(v.title)}</div>` +
      `<div style="font-size:26px;font-weight:700;letter-spacing:3px;color:${ctx.resolve(v.color)};margin:6px 0;">${ctx.resolve(v.code)}</div>` +
      `<div style="font-size:12px;color:#6b7280;">${ctx.resolve(v.note)}</div></div>`,
  },
];

const FONTS: FontOption[] = [
  { label: 'Inter (web font)', value: "Inter, Arial, Helvetica, sans-serif", url: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap' },
  { label: 'Playfair Display (web font)', value: "'Playfair Display', Georgia, serif", url: 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;700&display=swap' },
];
const ROWS_KEY = 'mailblocks-playground-rows';

function load(fallback: EmailDesign): EmailDesign {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return fallback;
}

function Root() {
  const [lib, setLib] = useState<Awaited<ReturnType<typeof demoLibrary>> | null>(null);
  useEffect(() => {
    demoLibrary().then(setLib);
  }, []);
  return lib ? <App store={lib.store} linked={lib.design} /> : null;
}

function App({ store, linked }: { store: Awaited<ReturnType<typeof demoLibrary>>['store']; linked: EmailDesign }) {
  const ref = useRef<EmailEditorHandle>(null);
  // ?empty=1 starts from an empty email (the starter screen).
  const [initial] = useState(() => (new URLSearchParams(location.search).get('empty') ? createDesign() : load(linked)));
  const [historyKey, setHistoryKey] = useState(0);
  const versions = React.useMemo(() => templateVersions(store, 'welcome'), [store, historyKey]);
  const [saved, setSaved] = useState<SavedRow[]>(() => JSON.parse(localStorage.getItem(ROWS_KEY) || '[]'));
  const [json, setJson] = useState<string | null>(null);
  const [admin, setAdmin] = useState(true);
  // ?config=demo shows the config prop: German labels, fewer blocks, two tabs, a hidden section, slots and an icon swap.
  const demoConfig = new URLSearchParams(location.search).get('config') === 'demo';
  const [look, setLook] = useState<'light' | 'dark' | 'system' | 'brand'>(() => (new URLSearchParams(location.search).get('theme') as any) || 'light');
  const [density, setDensity] = useState<'comfortable' | 'compact'>(() => (new URLSearchParams(location.search).get('density') as any) || 'comfortable');

  useEffect(() => localStorage.setItem(ROWS_KEY, JSON.stringify(saved)), [saved]);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <EmailEditor
        ref={ref}
        value={initial}
        onChange={(d) => localStorage.setItem(KEY, JSON.stringify(d))}
        themes={store}
        versions={versions}
        dataSchema={dealSchema}
        sampleData={renderData}
        mergeTags={[{ value: 'unsubscribe_url', label: 'Unsubscribe link', group: 'Sending' }]}
        onUploadImage={(file) =>
          new Promise((resolve, reject) => {
            // Demo only: inline the image. A real app uploads it and returns a URL.
            const r = new FileReader();
            r.onload = () => resolve(String(r.result));
            r.onerror = () => reject(r.error);
            r.readAsDataURL(file);
          })
        }
        components={store}
        customBlocks={CUSTOM_BLOCKS}
        fonts={FONTS}
        canLock={admin}
        config={
          demoConfig
            ? {
                messages: { Undo: 'Rückgängig', Redo: 'Wiederholen', Preview: 'Vorschau', Check: 'Prüfen', Blocks: 'Blöcke', Layers: 'Ebenen', Content: 'Inhalt', Heading: 'Überschrift', Text: 'Text', Button: 'Schaltfläche', Image: 'Bild', 'Email settings': 'E-Mail-Einstellungen', 'Sample data': 'Beispieldaten' },
                blocks: ['heading', 'text', 'button', 'image', 'custom:promo-code'],
                sidebar: { tabs: ['blocks', 'layers'] },
                inspector: { hiddenSections: ['Visibility'] },
                icons: { undo: '⟲', redo: '⟳' },
                slots: { inspectorTop: <div className="mb-hint" style={{ padding: 12 }} data-testid="slot">Your app's own panel content</div> },
              }
            : undefined
        }
        appearance={look === 'brand' ? { theme: 'light', density, tokens: { color: { accent: '#e11d48', accentHover: '#be123c', accentSoft: '#ffe4e6', accentText: '#be123c', focus: 'rgba(225, 29, 72, .25)', outlineHover: '#fda4af', outlineBody: '#fecdd3' }, radius: { sm: '2px', md: '2px', lg: '4px', xl: '6px' }, font: { family: 'Georgia, serif' } } } : { theme: look, density }}
        savedRows={saved}
        onSaveRow={(row) => setSaved((s) => [...s.filter((x) => x.id !== row.id), { ...row, id: `${row.id}-${Date.now()}` }])}
        toolbarExtra={
          <>
            <select className="mb-input" style={{ width: 'auto' }} value={look} onChange={(e) => setLook(e.target.value as any)} aria-label="Editor theme">
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System</option>
              <option value="brand">Custom tokens</option>
            </select>
            <select className="mb-input" style={{ width: 'auto' }} value={density} onChange={(e) => setDensity(e.target.value as any)} aria-label="Density">
              <option value="comfortable">Comfortable</option>
              <option value="compact">Compact</option>
            </select>
            <label className="mb-toggle" title="Brand admins can lock and unlock rows. Regular users can't edit locked content.">
              <input type="checkbox" checked={admin} onChange={(e) => setAdmin(e.target.checked)} />
              <span className="mb-toggle-track" />
              <span>Brand admin</span>
            </label>
            <button
              type="button"
              className="mb-btn"
              onClick={async () => {
                const d = ref.current?.getDesign();
                if (!d) return;
                await store.createTemplateVersion('welcome', d, { note: 'Saved from the playground', createdBy: 'You' });
                setHistoryKey((k) => k + 1);
              }}
            >
              Save version
            </button>
            <button type="button" className="mb-btn" onClick={() => setJson(ref.current?.exportJson() ?? '')}>
              Design JSON
            </button>
            <button
              type="button"
              className="mb-btn"
              onClick={() => {
                if (!confirmReset()) return;
                localStorage.removeItem(KEY);
                ref.current?.setDesign(linked);
              }}
            >
              Reset demo
            </button>
          </>
        }
        style={{ flex: 1 }}
      />
      {json !== null && (
        <div className="mb-scope mb-modal" data-mb-theme={look === 'brand' ? 'light' : look} onClick={() => setJson(null)}>
          <div className="mb-modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="mb-modal-head">
              <strong>Design JSON</strong>
              <span className="mb-spacer-flex" />
              <button type="button" className="mb-btn" onClick={() => setJson(null)}>Close</button>
            </div>
            <textarea className="mb-code" readOnly value={json} />
          </div>
        </div>
      )}
    </div>
  );
}

function confirmReset() {
  return typeof window.confirm === 'function' ? window.confirm('Replace the design with the demo?') : true;
}

createRoot(document.getElementById('root')!).render(<Root />);
