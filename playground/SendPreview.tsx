import React, { useEffect, useState } from 'react';
import type { ComponentStore, ThemeStore } from '../src/library';
import { renderEmailInBrowser } from '../src/render/browser';
import { toTemplateData } from '../src/render/template';
import type { RenderData } from '../src/data/types';
import type { EmailDesign } from '../src/schema/types';
import { buildMime, findLinks, findTags, findUnsafeLinks, isValidEmail, prepareEmail, type FoundLink, type PreparedEmail } from '../src/send';
import { useDialogFocus } from '../src/editor/dialog';

/**
 * What the email looks like on its way out: the send functions run on the
 * current design for one sample recipient, the way an app would call them
 * before handing the message to Gmail, Graph or SES. Nothing is sent.
 */

/** Settings for the sample send. Demo values only: the tracker and unsubscribe URLs go nowhere. */
interface SendSettings {
  from: string;
  to: string;
  click: boolean;
  utm: boolean;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  openPixel: boolean;
  unsubscribe: boolean;
  addMeta: boolean;
}

const DEFAULTS: SendSettings = {
  from: 'Acme Sales <sales@acme.example>',
  to: 'Sam Buyer <sam@acme.example>',
  click: true,
  utm: true,
  utmSource: 'easymails',
  utmMedium: 'email',
  utmCampaign: 'quote',
  openPixel: true,
  unsubscribe: true,
  addMeta: true,
};
const SETTINGS_KEY = 'mb-send-preview';
const TRACKER = 'https://t.example.com';
const UNSUBSCRIBE = 'https://acme.example/unsubscribe/r-123';
/** Gmail cuts off the HTML of a message past about 102 KB. */
const GMAIL_CLIP = 102 * 1024;

type Tab = 'summary' | 'links' | 'headers' | 'text' | 'raw';
const TABS: [Tab, string][] = [
  ['summary', 'Summary'],
  ['links', 'Links'],
  ['headers', 'Headers'],
  ['text', 'Plain text'],
  ['raw', 'Raw message'],
];

interface Result {
  email: PreparedEmail;
  raw: string;
  headers: [string, string][];
  links: Array<FoundLink & { final: string; status: 'tracked' | 'tagged' | 'skipped' | 'excluded' | 'other' }>;
  preheader: string;
  lang: string;
  dir: string;
  warnings: string[];
}

const kb = (s: string) => new TextEncoder().encode(s).length / 1024;

/** The raw headers of a MIME message, unfolded, in order. */
function headersOf(raw: string): [string, string][] {
  const head = raw.split(/\r?\n\r?\n/)[0] ?? '';
  return head
    .replace(/\r?\n[ \t]+/g, ' ')
    .split(/\r?\n/)
    .map((line) => {
      const i = line.indexOf(':');
      return [line.slice(0, i), line.slice(i + 1).trim()] as [string, string];
    })
    .filter(([k]) => k);
}

async function prepare(design: EmailDesign, subject: string, data: RenderData, s: SendSettings, stores: { components: ComponentStore; themes: ThemeStore }): Promise<Result> {
  const rendered = await renderEmailInBrowser(design, { data, components: stores.components, themes: stores.themes });
  const fields = toTemplateData(data);
  const email = prepareEmail(rendered.html, {
    subject,
    data: {
      ...fields,
      // The unsubscribe link must not go through the click tracker.
      unsubscribe_url: () => ({ url: UNSUBSCRIBE, track: false }),
    },
    addMeta: s.addMeta,
    utm: s.utm ? { utm_source: s.utmSource, utm_medium: s.utmMedium, utm_campaign: s.utmCampaign } : undefined,
    click: s.click ? (link) => `${TRACKER}/c/r-123/${link.index}?u=${encodeURIComponent(link.url)}` : undefined,
    openPixel: s.openPixel ? `${TRACKER}/o/r-123.gif` : undefined,
    unsubscribe: s.unsubscribe ? { url: UNSUBSCRIBE, mailto: 'unsubscribe@acme.example' } : undefined,
  });
  const warnings = [...rendered.warnings];
  let raw = '';
  try {
    raw = buildMime({ from: s.from, to: s.to, subject: email.subject ?? '', html: email.html, text: email.text, headers: email.headers, date: new Date() });
  } catch (e) {
    warnings.push((e as Error).message);
  }
  // Every link in the final HTML, matched back to what it was before tracking.
  const before = findLinks(rendered.html, { allLinks: true, includeNoTrack: true });
  const tracked = new Map(email.tracked.map((t) => [t.tracked, t]));
  const after = findLinks(email.html, { allLinks: true, includeNoTrack: true });
  const links = after.map((l, i) => {
    const t = tracked.get(l.url);
    // A link that was a merge tag ({{unsubscribe_url}}) goes where the tag's value points.
    const before_ = before[i]?.url ?? l.url;
    const original = t ? t.url : before_.includes('{{') ? l.url : before_;
    const status: Result['links'][number]['status'] = t ? 'tracked' : !/^https?:/i.test(original) ? 'other' : l.noTrack ? 'excluded' : original !== l.url ? 'tagged' : 'skipped';
    return { ...l, text: before[i]?.text ?? l.text, url: original, final: l.url, status };
  });
  const left = findTags(email.html).concat(email.subject ? findTags(email.subject) : []);
  if (left.length) warnings.push(`Merge tags with no value: ${[...new Set(left)].map((t) => `{{${t}}}`).join(', ')}`);
  for (const u of findUnsafeLinks(email.html)) warnings.push(`Unsafe link in <${u.tag} ${u.attribute}>: ${u.url.slice(0, 60)}`);
  if (kb(email.html) * 1024 > GMAIL_CLIP) warnings.push(`The HTML is ${kb(email.html).toFixed(0)} KB. Gmail cuts off messages past 102 KB.`);
  if (!isValidEmail(s.to.replace(/^.*</, '').replace(/>.*$/, ''))) warnings.push('The To address is not a valid email address.');
  const doc = new DOMParser().parseFromString(email.html, 'text/html');
  // The preheader is the hidden block at the top of the body.
  const hidden = doc.body.firstElementChild as HTMLElement | null;
  const preheader = hidden && /display\s*:\s*none/i.test(hidden.getAttribute('style') ?? '') ? (hidden.textContent ?? '').replace(/[\u034f\u200c\u00a0\s]+/g, ' ').trim() : '';
  return {
    email,
    raw,
    headers: raw ? headersOf(raw) : Object.entries(email.headers),
    links,
    preheader,
    lang: doc.documentElement.getAttribute('lang') ?? '',
    dir: doc.documentElement.getAttribute('dir') || doc.body.getAttribute('dir') || 'ltr',
    warnings,
  };
}

function loadSettings(): SendSettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };
  } catch {
    return DEFAULTS;
  }
}

export function SendPreview({
  design,
  subject,
  data,
  components,
  themes,
  onClose,
}: {
  design: EmailDesign;
  subject: string;
  data: RenderData;
  components: ComponentStore;
  themes: ThemeStore;
  onClose: () => void;
}) {
  const [settings, setSettings] = useState<SendSettings>(loadSettings);
  const [tab, setTab] = useState<Tab>('summary');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const dialog = useDialogFocus<HTMLDivElement>();
  const set = (patch: Partial<SendSettings>) => setSettings((s) => ({ ...s, ...patch }));
  useEffect(() => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)), [settings]);
  useEffect(() => {
    let live = true;
    const id = setTimeout(() => {
      prepare(design, subject, data, settings, { components, themes })
        .then((r) => live && (setResult(r), setError('')))
        .catch((e) => live && setError(String(e?.message ?? e)));
    }, 150);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [design, subject, data, settings, components, themes]);

  const download = () => {
    if (!result?.raw) return;
    const url = URL.createObjectURL(new Blob([result.raw], { type: 'message/rfc822' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'preview.eml' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="mb-scope mb-modal" onClick={onClose}>
      <div
        className="mb-modal-panel sp-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sp-title"
        ref={dialog.ref}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          dialog.onKeyDown(e);
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-modal-head">
          <h2 id="sp-title" className="sp-title">Send preview</h2>
          <span className="mb-hint">What your app would send to one recipient. Nothing is sent.</span>
          <button type="button" className="mb-btn mb-modal-close" onClick={onClose}>Close</button>
        </div>
        <div className="sp-body">
          <form className="sp-settings" onSubmit={(e) => e.preventDefault()} aria-label="Send settings">
            <TextField label="From" value={settings.from} onChange={(from) => set({ from })} />
            <TextField label="To" value={settings.to} onChange={(to) => set({ to })} />
            <Check label="Click tracking" hint={`Links go through ${TRACKER}`} value={settings.click} onChange={(click) => set({ click })} />
            <Check label="Campaign tags (UTM)" value={settings.utm} onChange={(utm) => set({ utm })} />
            {settings.utm && (
              <div className="sp-utm">
                <TextField label="utm_source" value={settings.utmSource} onChange={(utmSource) => set({ utmSource })} mono />
                <TextField label="utm_medium" value={settings.utmMedium} onChange={(utmMedium) => set({ utmMedium })} mono />
                <TextField label="utm_campaign" value={settings.utmCampaign} onChange={(utmCampaign) => set({ utmCampaign })} mono />
              </div>
            )}
            <Check label="Open tracking pixel" value={settings.openPixel} onChange={(openPixel) => set({ openPixel })} />
            <Check label="Unsubscribe headers" hint="List-Unsubscribe with one-click" value={settings.unsubscribe} onChange={(unsubscribe) => set({ unsubscribe })} />
            <Check label="Add missing meta tags" hint="Doctype, charset, viewport" value={settings.addMeta} onChange={(addMeta) => set({ addMeta })} />
            <button type="button" className="mb-btn" onClick={() => setSettings(DEFAULTS)}>Reset</button>
          </form>
          <div className="sp-main">
            <div className="sp-tabs" role="tablist" aria-label="Send preview">
              {TABS.map(([id, label]) => (
                <button key={id} type="button" role="tab" id={`sp-tab-${id}`} aria-selected={tab === id} aria-controls="sp-tabpanel" className={tab === id ? 'is-active' : ''} onClick={() => setTab(id)}>
                  {label}
                  {id === 'links' && result ? <span className="sp-count">{result.links.length}</span> : null}
                </button>
              ))}
            </div>
            <div className="sp-tabpanel" id="sp-tabpanel" role="tabpanel" aria-labelledby={`sp-tab-${tab}`} tabIndex={0}>
              {error && <p className="sp-error">{error}</p>}
              {!result && !error && <p className="mb-hint">Preparing…</p>}
              {result && tab === 'summary' && <Summary r={result} settings={settings} />}
              {result && tab === 'links' && <Links r={result} />}
              {result && tab === 'headers' && (
                <table className="sp-table">
                  <thead>
                    <tr>
                      <th scope="col">Header</th>
                      <th scope="col">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.headers.map(([k, v], i) => (
                      <tr key={i}>
                        <th scope="row" className="sp-mono">{k}</th>
                        <td className="sp-mono sp-wrap">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {result && tab === 'text' && <pre className="sp-pre">{result.email.text ?? ''}</pre>}
              {result && tab === 'raw' && (
                <>
                  <div className="sp-actions">
                    <button type="button" className="mb-btn" onClick={download} disabled={!result.raw}>Download .eml</button>
                    <button type="button" className="mb-btn" onClick={() => navigator.clipboard?.writeText(result.raw)} disabled={!result.raw}>Copy</button>
                    <span className="mb-hint">{kb(result.raw).toFixed(1)} KB. Open the .eml in a mail app to see it as sent.</span>
                  </div>
                  <pre className="sp-pre">{result.raw}</pre>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Summary({ r, settings }: { r: Result; settings: SendSettings }) {
  const tracked = r.links.filter((l) => l.status === 'tracked').length;
  const htmlKb = kb(r.email.html);
  const rows: [string, React.ReactNode][] = [
    ['From', settings.from],
    ['To', settings.to],
    ['Subject', r.email.subject || <em>No subject</em>],
    ['Preheader', r.preheader || <em>None. The inbox shows the start of the email instead.</em>],
    ['Language', r.lang ? `${r.lang} (${r.dir === 'rtl' ? 'right to left' : 'left to right'})` : <em>Not set</em>],
    ['Links', `${r.links.length} in the email, ${tracked} tracked`],
    ['Open tracking', settings.openPixel ? 'A 1×1 image at the end of the email' : 'Off'],
    ['Unsubscribe', r.email.headers['List-Unsubscribe'] ? 'Headers set, so mail apps show an Unsubscribe button' : 'No headers. Gmail and Yahoo require them from bulk senders.'],
    ['Size', `HTML ${htmlKb.toFixed(1)} KB of Gmail's 102 KB, whole message ${kb(r.raw).toFixed(1)} KB`],
  ];
  return (
    <>
      {r.warnings.length > 0 ? (
        <ul className="sp-warnings" aria-label="Problems">
          {r.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      ) : (
        <p className="sp-ok">No problems found.</p>
      )}
      <dl className="sp-summary">
        {rows.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </React.Fragment>
        ))}
      </dl>
      <div className="sp-gauge" role="meter" aria-label="Size against Gmail's clipping limit" aria-valuemin={0} aria-valuemax={102} aria-valuenow={Math.round(htmlKb)}>
        <span style={{ width: `${Math.min(100, (htmlKb / 102) * 100)}%` }} className={htmlKb > 90 ? 'is-high' : ''} />
      </div>
    </>
  );
}

const STATUS: Record<Result['links'][number]['status'], string> = {
  tracked: 'Tracked',
  tagged: 'Tagged, not tracked',
  skipped: 'Not tracked',
  excluded: 'Kept out of tracking',
  other: 'Not a web link',
};
const KIND: Record<string, string> = { anchor: 'Link', area: 'Image map', 'vml-button': 'Outlook button', vml: 'Outlook shape', outlook: 'Outlook only', text: 'URL in text' };

function Links({ r }: { r: Result }) {
  if (!r.links.length) return <p className="mb-hint">The email has no links.</p>;
  return (
    <table className="sp-table">
      <thead>
        <tr>
          <th scope="col">Text</th>
          <th scope="col">Goes to</th>
          <th scope="col">Sent as</th>
        </tr>
      </thead>
      <tbody>
        {r.links.map((l, i) => (
          <tr key={i}>
            <td>
              <div className="sp-link-text">{l.text || '—'}</div>
              <div className="mb-hint">
                {KIND[l.kind] ?? l.kind} · <span className={`sp-status is-${l.status}`}>{STATUS[l.status]}</span>
              </div>
            </td>
            <td className="sp-mono sp-wrap">{l.url}</td>
            <td className="sp-mono sp-wrap">{l.final === l.url ? <span className="mb-hint">Unchanged</span> : l.final}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TextField({ label, value, onChange, mono }: { label: string; value: string; onChange: (v: string) => void; mono?: boolean }) {
  const id = React.useId();
  return (
    <div className="mb-field">
      <label className="mb-label" htmlFor={id}>{label}</label>
      <input id={id} className={`mb-input${mono ? ' sp-mono' : ''}`} dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Check({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="sp-check">
      <label className="mb-toggle">
        <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
        <span className="mb-toggle-track" />
        <span>{label}</span>
      </label>
      {hint && <span className="mb-hint">{hint}</span>}
    </div>
  );
}

