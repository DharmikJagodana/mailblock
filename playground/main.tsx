import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CustomBlockDef, EditorConfig, EmailEditor, EmailEditorHandle, EmailPreview, FontOption, HistoryPanel, SavedRow, templateVersions, ToolbarMenu } from '../src/editor';
import { renderEmailInBrowser } from '../src/render/browser';
import { createDesign } from '../src/schema/defaults';
import '../src/editor/styles.css';
import type { EmailDesign } from '../src/schema/types';
import { dealSchema, renderData } from '../test/fixtures/deal';

// The canvas follows the email's own Formats settings; send a locale with the data to preview a reader's.
/** Editor interface languages the playground offers. */
const UI_LOCALES: [string, string][] = [['auto', 'your browser\'s language'], ['en', 'English'], ['ar', 'Arabic'], ['de', 'German'], ['fr', 'French'], ['es', 'Spanish'], ['pseudo', 'pseudo text (shows untranslated strings)']];

/** ?config=demo: a host app that trims and relabels the editor. */
const DEMO_CONFIG: EditorConfig = {
                messages: { Undo: 'Rückgängig', Redo: 'Wiederholen', Preview: 'Vorschau', Check: 'Prüfen', Blocks: 'Blöcke', Layers: 'Ebenen', Content: 'Inhalt', Heading: 'Überschrift', Text: 'Text', Button: 'Schaltfläche', Image: 'Bild', 'Email settings': 'E-Mail-Einstellungen', 'Sample data': 'Beispieldaten' },
                blocks: ['heading', 'text', 'button', 'image', 'custom:promo-code'],
                sidebar: { tabs: ['blocks', 'layers'] },
                inspector: { hiddenSections: ['Visibility'] },
                icons: { undo: '⟲', redo: '⟳' },
                slots: { inspectorTop: <div className="mb-hint" style={{ padding: 12 }} data-testid="slot">Your app's own panel content</div> },
              };

const { locale: _l, timezone: _z, ...editorSample } = renderData;
import { demoDesign } from './demo';
import { demoLibrary } from './library';
import { addLanguage, setTranslation, textOnly, translatableFields } from '../src/api/translations';

/** A German version with some fields translated, to show the Languages panel (the rest shows as to do). */
/** The demo's German and Arabic versions, keyed by the English text (merge tags stay as written). */
const VERSIONS: Record<string, { name: string; text: Record<string, string> }> = {
  de: {
    name: 'Deutsch',
    text: {
      'Your quote is ready': 'Ihr Angebot ist fertig',
      'Your quote for {{item.name}} is ready': 'Ihr Angebot für {{item.name}} ist fertig',
      'Hi there, here is the quote for {{item.name}}. It was prepared by {{item.person}} and is valid until {{item.close_date}}.':
        '<p>Hallo, hier ist das Angebot für <strong>{{item.name}}</strong>. Erstellt von {{item.person}}, gültig bis {{item.close_date}}.</p>',
      'This offer has ended.': 'Dieses Angebot ist abgelaufen.',
      Stage: 'Phase',
      'Project window': 'Projektzeitraum',
      'Quote value': 'Angebotswert',
      Progress: 'Fortschritt',
      'Line items': 'Positionen',
      'Each item in detail': 'Jede Position im Detail',
      Quantity: 'Menge',
      'Unit price': 'Stückpreis',
      Due: 'Fällig',
      Status: 'Status',
      Total: 'Summe',
      'Your contacts': 'Ihre Ansprechpartner',
      'Review and sign': 'Prüfen und unterschreiben',
      'Nothing to show.': 'Nichts anzuzeigen.',
      'Item|Qty|Unit price|Total|Status': 'Position|Menge|Stückpreis|Summe|Status',
      Name: 'Name',
    },
  },
  ar: {
    name: 'العربية',
    text: {
      'Your quote is ready': 'عرض السعر جاهز',
      'Your quote for {{item.name}} is ready': 'عرض السعر لـ {{item.name}} جاهز',
      'Hi there, here is the quote for {{item.name}}. It was prepared by {{item.person}} and is valid until {{item.close_date}}.':
        '<p>مرحبًا، هذا عرض السعر لـ <strong>{{item.name}}</strong>. أعدّه {{item.person}} وهو صالح حتى {{item.close_date}}.</p>',
      'This offer has ended.': 'انتهى هذا العرض.',
      Stage: 'المرحلة',
      'Project window': 'مدة المشروع',
      'Quote value': 'قيمة العرض',
      Progress: 'التقدم',
      'Line items': 'البنود',
      'Each item in detail': 'تفاصيل كل بند',
      Quantity: 'الكمية',
      'Unit price': 'سعر الوحدة',
      Due: 'الاستحقاق',
      Status: 'الحالة',
      Total: 'الإجمالي',
      'Your contacts': 'جهات الاتصال',
      'Review and sign': 'راجِع ووقّع',
      'Nothing to show.': 'لا يوجد ما يُعرض.',
      'Item|Qty|Unit price|Total|Status': 'البند|الكمية|سعر الوحدة|الإجمالي|الحالة',
      Name: 'الاسم',
    },
  },
};
function withVersions(d: EmailDesign): EmailDesign {
  let out = d;
  for (const [code, v] of Object.entries(VERSIONS)) {
    if (out.translations?.[code]) continue;
    out = addLanguage(out, { language: code, name: v.name }).design;
    const content: Record<string, unknown> = {};
    for (const f of translatableFields(out)) {
      if (Array.isArray(f.value) && f.value.every((x) => typeof x === 'string')) {
        const t = v.text[(f.value as string[]).join('|')];
        if (t) content[f.key] = t.split('|');
        continue;
      }
      const text = typeof f.value === 'string' ? textOnly(f.value) : '';
      const t = v.text[text];
      if (!t) continue;
      content[f.key] = t.startsWith('<p>') || typeof f.value !== 'string' || !f.value.startsWith('<p>') ? t : `<p>${t}</p>`;
    }
    out = setTranslation(out, { language: code, content }).design;
  }
  return out;
}

const KEY = 'mailblocks-playground-design-v5';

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
  const [initial] = useState(() => (new URLSearchParams(location.search).get('empty') ? createDesign() : load(withVersions(linked))));
  const [historyKey, setHistoryKey] = useState(0);
  const versions = React.useMemo(() => templateVersions(store, 'welcome'), [store, historyKey]);
  const [saved, setSaved] = useState<SavedRow[]>(() => JSON.parse(localStorage.getItem(ROWS_KEY) || '[]'));
  const [json, setJson] = useState<string | null>(null);
  const [admin, setAdmin] = useState(true);
  // ?config=demo shows the config prop: German labels, fewer blocks, two tabs, a hidden section, slots and an icon swap.
  const demoConfig = new URLSearchParams(location.search).get('config') === 'demo';
  const [look, setLook] = useState<string>(() => localStorage.getItem('mb-look') || new URLSearchParams(location.search).get('theme') || 'light');
  const [density, setDensity] = useState<'comfortable' | 'compact'>(() => (localStorage.getItem('mb-density') as any) || (new URLSearchParams(location.search).get('density') as any) || 'comfortable');
  const [brand, setBrand] = useState(false);
  // The app owns the subject, saving, preview and history; the editor only edits.
  const [subject, setSubject] = useState(() => localStorage.getItem('mb-subject') ?? 'Your quote for {{item.name}}');
  const [status, setStatus] = useState('All changes saved');
  const [panel, setPanel] = useState<'history' | 'preview' | null>(null);
  // Until someone picks a language, the editor follows the browser's ("auto").
  const [uiLocale, setUiLocale] = useState(() => localStorage.getItem('mb-ui-locale') || 'auto');
  useEffect(() => localStorage.setItem('mb-ui-locale', uiLocale), [uiLocale]);
  const editorConfig = useMemo<EditorConfig>(
    () => ({
      ...(demoConfig ? DEMO_CONFIG : {}),
      locale: uiLocale === 'pseudo' ? 'en' : uiLocale === 'auto' ? undefined : uiLocale,
      // Pseudo: every translated string shows in [brackets], so untranslated text stands out.
      ...(uiLocale === 'pseudo'
        ? {
            translate: (s: string) => {
              ((window as unknown as { __mbKeys?: Set<string> }).__mbKeys ??= new Set()).add(s);
              return `[${s}]`;
            },
          }
        : {}),
    }),
    [demoConfig, uiLocale]
  );
  const [current, setCurrent] = useState<EmailDesign>(initial);
  const hostTheme = look === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : look;

  useEffect(() => localStorage.setItem(ROWS_KEY, JSON.stringify(saved)), [saved]);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <header className="pg-bar" data-theme={hostTheme}>
        <div className="pg-title">
          <strong>Welcome email</strong>
          <span>{status}</span>
        </div>
        <span className="pg-spacer" />
        <button type="button" className={`pg-btn pg-ghost${panel === 'history' ? ' is-on' : ''}`} onClick={() => setPanel(panel === 'history' ? null : 'history')}>History</button>
        <ToolbarMenu
          className="pg-menu mb-scope"
          icon={<span aria-hidden="true">⋯</span>}
          label="Playground"
          items={[
            { kind: 'check', label: 'Brand admin (can lock rows)', checked: admin, onChange: setAdmin },
            { kind: 'check', label: 'Custom editor colours', checked: brand, onChange: setBrand },
            { kind: 'separator' },
            ...UI_LOCALES.map(([code, name]) => ({ kind: 'check' as const, label: `Editor in ${name}`, checked: uiLocale === code, onChange: () => setUiLocale(code) })),
            { kind: 'separator' },
            { label: 'Design JSON', onSelect: () => setJson(ref.current?.exportJson() ?? '') },
            {
              label: 'Reset demo',
              onSelect: () => {
                if (!confirmReset()) return;
                localStorage.removeItem(KEY);
                ref.current?.setDesign(linked);
              },
            },
          ]}
        />
        <button type="button" className="pg-btn" onClick={() => setPanel('preview')}>Preview</button>
        <button
          type="button"
          className="pg-btn pg-primary"
          onClick={async () => {
            const d = ref.current?.getDesign();
            if (!d) return;
            const v = await store.createTemplateVersion('welcome', d, { note: 'Saved from the playground', createdBy: 'You' });
            setHistoryKey((k) => k + 1);
            setStatus(`Saved as v${v.version}`);
          }}
        >
          Save<span className="pg-long"> version</span>
        </button>
      </header>
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
      <EmailEditor
        ref={ref}
        value={initial}
        onChange={(d) => {
          localStorage.setItem(KEY, JSON.stringify(d));
          setCurrent(d);
          setStatus('All changes saved');
        }}
        subject={subject}
        onSubjectChange={(v) => {
          setSubject(v);
          localStorage.setItem('mb-subject', v);
        }}
        onAppearanceChange={(a) => {
          setLook(a.theme);
          setDensity(a.density);
          localStorage.setItem('mb-look', a.theme);
          localStorage.setItem('mb-density', a.density);
        }}
        themes={store}
        dataSchema={dealSchema}
        sampleData={editorSample}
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
        config={editorConfig}
        appearance={brand ? { theme: look, density, tokens: { color: { accent: '#e11d48', accentHover: '#be123c', accentSoft: '#ffe4e6', accentText: '#be123c', focus: 'rgba(225, 29, 72, .25)', outlineHover: '#fda4af', outlineBody: '#fecdd3' }, radius: { sm: '2px', md: '2px', lg: '4px', xl: '6px' }, font: { family: 'Georgia, serif' } } } : { theme: look, density }}
        savedRows={saved}
        onSaveRow={(row) => setSaved((s) => [...s.filter((x) => x.id !== row.id), { ...row, id: `${row.id}-${Date.now()}` }])}
        style={{ flex: 1 }}
      />
      </div>
      {panel === 'history' && (
        <div className="mb-scope pg-side" data-mb-theme={hostTheme}>
          <HistoryPanel
            source={versions}
            design={current}
            onSelect={(sel) => ref.current?.select(sel)}
            onClose={() => setPanel(null)}
            render={(d, opts) => renderEmailInBrowser(d, { components: store, themes: store, ...opts })}
            onRestore={(v, d) => {
              ref.current?.setDesign(d);
              setStatus(`Restored v${v}`);
            }}
          />
        </div>
      )}
      </div>
      {panel === 'preview' && (
        <div data-mb-theme={hostTheme}>
          <EmailPreview design={current} data={renderData} components={store} themes={store} config={editorConfig} onClose={() => setPanel(null)} />
        </div>
      )}
      {json !== null && (
        <div className="mb-scope mb-modal" data-mb-theme={hostTheme} onClick={() => setJson(null)}>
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
