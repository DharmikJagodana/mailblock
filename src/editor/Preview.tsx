import React, { useEffect, useMemo, useState } from 'react';
import { renderEmailInBrowser } from '../render/browser';
import type { RenderResult } from '../render/render';
import type { CustomBlockRenderer } from '../render/toMjml';
import type { TemplateLanguage } from '../render/template';
import type { RenderData } from '../data/types';
import type { EmailDesign } from '../schema/types';
import { EditorContext } from './context';
import type { ComponentSource } from '../library/types';
import { useIcon, useT } from './config';
import type { ResolvedTheme } from '../theme/types';

type Tab = 'email' | 'html' | 'text' | 'template';
type Theme = 'light' | 'dark' | 'inverted';

/** Forces the email's own prefers-color-scheme rules on, as Apple Mail does in dark mode. */
function darkHtml(html: string): string {
  return html.replace(/@media\s*\(prefers-color-scheme:\s*dark\)/g, '@media all');
}

/** Approximates clients (Gmail app, Outlook.com) that invert colours themselves. */
function invertedHtml(html: string): string {
  const css = '<style>html{filter:invert(1) hue-rotate(180deg);background:#fff}img{filter:invert(1) hue-rotate(180deg)}</style>';
  return html.includes('</head>') ? html.replace('</head>', `${css}</head>`) : css + html;
}

export function Preview({
  design,
  data,
  tokenPrefix,
  customBlocks,
  onClose,
  theme: emailTheme = null,
  components: componentsProp,
}: {
  /** Your component store, for designs with linked components (inside the editor it uses the editor's). */
  components?: ComponentSource | null;
  design: EmailDesign;
  /** The theme to render with (already loaded). */
  theme?: ResolvedTheme | null;
  data?: RenderData | null;
  tokenPrefix?: string;
  customBlocks?: Record<string, CustomBlockRenderer>;
  onClose: () => void;
}) {
  const t = useT();
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [theme, setTheme] = useState<Theme>('light');
  const components = componentsProp ?? React.useContext(EditorContext)?.components ?? null;
  data = data ?? null;
  const [withData, setWithData] = useState(!!data);
  const [result, setResult] = useState<RenderResult | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('email');
  const [lang, setLang] = useState<TemplateLanguage>('liquid');
  const [template, setTemplate] = useState<RenderResult | null>(null);

  useEffect(() => {
    let live = true;
    setResult(null);
    renderEmailInBrowser(design, { data: withData ? data : null, tokenPrefix, customBlocks, ...(emailTheme ? { theme: emailTheme } : {}), ...(components ? { components, onMissingComponent: 'skip' as const } : {}) })
      .then((r) => live && setResult(r))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [design, data, withData, tokenPrefix, customBlocks, components, emailTheme]);

  useEffect(() => {
    if (tab !== 'template') return;
    let live = true;
    setTemplate(null);
    renderEmailInBrowser(design, { data: null, templateLanguage: lang, customBlocks, ...(emailTheme ? { theme: emailTheme } : {}), ...(components ? { components, onMissingComponent: 'skip' as const } : {}) })
      .then((r) => live && setTemplate(r))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [design, tab, lang, customBlocks, components, emailTheme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const shown = useMemo(() => {
    if (!result) return '';
    if (theme === 'dark') return darkHtml(result.html);
    if (theme === 'inverted') return invertedHtml(result.html);
    return result.html;
  }, [result, theme]);

  const copyText = tab === 'html' ? result?.html : tab === 'text' ? result?.text : tab === 'template' ? template?.html : undefined;

  return (
    <div className="mb-modal mb-scope" role="dialog" aria-modal="true" aria-label={t('Preview')} onClick={onClose}>
      <div className="mb-modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="mb-modal-head">
          <div className="mb-segmented">
            {(['email', 'html', 'text', 'template'] as Tab[]).map((t) => (
              <button key={t} type="button" className={tab === t ? 'is-active' : ''} onClick={() => setTab(t)}>
                {t === 'email' ? 'Email' : t === 'html' ? 'HTML' : t === 'text' ? 'Plain text' : 'Template'}
              </button>
            ))}
          </div>
          {tab === 'email' && (
            <>
              <div className="mb-segmented">
                <button type="button" className={device === 'desktop' ? 'is-active' : ''} onClick={() => setDevice('desktop')}>{t('Desktop')}</button>
                <button type="button" className={device === 'mobile' ? 'is-active' : ''} onClick={() => setDevice('mobile')}>{t('Mobile')}</button>
              </div>
              <div className="mb-segmented" title={t('Dark: the email\'s own dark colours (Apple Mail, iOS). Inverted: clients that flip colours themselves (Gmail app, Outlook.com).')}>
                <button type="button" className={theme === 'light' ? 'is-active' : ''} onClick={() => setTheme('light')}>{t('Light')}</button>
                <button type="button" className={theme === 'dark' ? 'is-active' : ''} onClick={() => setTheme('dark')}>{t('Dark')}</button>
                <button type="button" className={theme === 'inverted' ? 'is-active' : ''} onClick={() => setTheme('inverted')}>{t('Inverted')}</button>
              </div>
            </>
          )}
          {tab === 'template' && (
            <div className="mb-segmented">
              <button type="button" className={lang === 'liquid' ? 'is-active' : ''} onClick={() => setLang('liquid')}>{t('Liquid')}</button>
              <button type="button" className={lang === 'handlebars' ? 'is-active' : ''} onClick={() => setLang('handlebars')}>{t('Handlebars')}</button>
            </div>
          )}
          {data && tab !== 'template' && (
            <label className="mb-toggle">
              <input type="checkbox" checked={withData} onChange={(e) => setWithData(e.target.checked)} />
              <span className="mb-toggle-track" />
              <span>{t('Sample data')}</span>
            </label>
          )}
          <span className="mb-spacer-flex" />
          {result && (
            <span className={`mb-size${result.sizeKb > 92 ? ' is-warn' : ''}`} title={t('Gmail clips emails over 102 KB')}>
              {t('{size} KB', { size: result.sizeKb.toFixed(1) })}
            </span>
          )}
          {copyText != null && (
            <button type="button" className="mb-btn" onClick={() => navigator.clipboard?.writeText(copyText)}>
              {t('Copy')}
            </button>
          )}
          <button type="button" className="mb-btn" onClick={onClose}>
            {t('Close')}
          </button>
        </div>
        {result && (result.warnings.length > 0 || result.errors.length > 0) && (
          <div className="mb-warnings">
            {[...result.errors.map((e) => `Error: ${e}`), ...result.warnings].map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        )}
        <div className="mb-modal-body">
          {error && <div className="mb-error">{error}</div>}
          {!result && !error && <div className="mb-muted mb-center">{t('Rendering…')}</div>}
          {result && tab === 'email' && (
            <iframe
              title={t('Email preview')}
              className="mb-preview-frame"
              style={{ width: device === 'mobile' ? 375 : '100%', colorScheme: theme === 'light' ? 'light' : 'dark' }}
              srcDoc={shown}
              sandbox="allow-popups allow-popups-to-escape-sandbox"
            />
          )}
          {result && tab === 'html' && <textarea className="mb-code" readOnly value={result.html} />}
          {result && tab === 'text' && <textarea className="mb-code mb-code-text" readOnly value={result.text} />}
          {tab === 'template' &&
            (template ? (
              <textarea className="mb-code" readOnly value={template.html} />
            ) : (
              <div className="mb-muted mb-center">{t('Building {language} template…', { language: lang === 'liquid' ? 'Liquid' : 'Handlebars' })}</div>
            ))}
        </div>
      </div>
    </div>
  );
}
