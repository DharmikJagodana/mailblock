import React, { useEffect, useMemo, useState } from 'react';
import { renderEmailInBrowser } from '../render/browser';
import type { RenderResult } from '../render/render';
import type { CustomBlockRenderer } from '../render/toMjml';
import type { TemplateLanguage } from '../render/template';
import type { RenderData } from '../data/types';
import type { EmailDesign } from '../schema/types';
import { EditorContext } from './context';
import type { ComponentSource } from '../library/types';
import { ConfigContext, DEFAULT_RESOLVED_CONFIG, useIcon, useResolvedConfig, useT, useUiLocale, type EditorConfig } from './config';
import type { ThemeSource } from '../library/types';
import { languageName } from './langCodes';
import type { ResolvedTheme } from '../theme/types';
import { useDialogFocus } from './dialog';

type Tab = 'email' | 'html' | 'text' | 'template';
type Theme = 'light' | 'dark' | 'inverted';

const TAB_LABELS: Record<Tab, string> = { email: 'Email', html: 'HTML', text: 'Plain text', template: 'Template' };

/** Forces the email's own prefers-color-scheme rules on, as Apple Mail does in dark mode. */
function darkHtml(html: string): string {
  return html.replace(/@media\s*\(prefers-color-scheme:\s*dark\)/g, '@media all');
}

/** Approximates clients (Gmail app, Outlook.com) that invert colours themselves. */
function invertedHtml(html: string): string {
  const css = '<style>html{filter:invert(1) hue-rotate(180deg);background:#fff}img{filter:invert(1) hue-rotate(180deg)}</style>';
  return html.includes('</head>') ? html.replace('</head>', `${css}</head>`) : css + html;
}

type PreviewProps = {
  /** Your component store, for designs with linked components (inside the editor it uses the editor's). */
  components?: ComponentSource | null;
  design: EmailDesign;
  /** The theme to render with (already loaded). */
  theme?: ResolvedTheme | null;
  /** Where themes are loaded from, for designs that point at one. */
  themes?: ThemeSource | null;
  data?: RenderData | null;
  tokenPrefix?: string;
  customBlocks?: Record<string, CustomBlockRenderer>;
  onClose: () => void;
  /** The language version to show first (a key of design.translations); the reader can switch. Default: the main language. */
  language?: string | null;
  /**
   * Interface language and wording, as for the editor. Outside an editor the
   * preview follows the browser's language by default; inside one it uses the editor's.
   */
  config?: EditorConfig;
  /** How it opens: desktop or phone width. Default: desktop. */
  device?: 'desktop' | 'mobile';
  /** How it opens: light, the email's own dark colours, or colours inverted by the mail app. Default: light. */
  colorScheme?: Theme;
};

/** Preview of the finished email: desktop and phone, light and dark, HTML and plain text, each language version. */
export function Preview(props: PreviewProps) {
  const outer = React.useContext(ConfigContext);
  const own = useResolvedConfig(props.config);
  if (!props.config && outer !== DEFAULT_RESOLVED_CONFIG) return <PreviewView {...props} />;
  return (
    <ConfigContext.Provider value={own}>
      <PreviewView {...props} />
    </ConfigContext.Provider>
  );
}

function PreviewView({
  design,
  data,
  tokenPrefix,
  customBlocks,
  onClose,
  theme: emailTheme = null,
  components: componentsProp,
  language: languageProp = null,
  themes = null,
  device: deviceProp = 'desktop',
  colorScheme = 'light',
}: PreviewProps) {
  const t = useT();
  const [device, setDevice] = useState<'desktop' | 'mobile'>(deviceProp);
  const [theme, setTheme] = useState<Theme>(colorScheme);
  const components = componentsProp ?? React.useContext(EditorContext)?.components ?? null;
  data = data ?? null;
  const [withData, setWithData] = useState(!!data);
  const [result, setResult] = useState<RenderResult | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('email');
  const [lang, setLang] = useState<TemplateLanguage>('liquid');
  const [template, setTemplate] = useState<RenderResult | null>(null);
  const { locale: uiLocale, dir: uiDir } = useUiLocale();
  const versions = Object.keys(design.translations ?? {});
  const [language, setLanguage] = useState<string | null>(languageProp && design.translations?.[languageProp] ? languageProp : null);
  const shownLanguage = language && design.translations?.[language] ? language : null;

  useEffect(() => {
    let live = true;
    setResult(null);
    renderEmailInBrowser(design, { data: withData ? data : null, language: shownLanguage, tokenPrefix, customBlocks, ...(themes ? { themes } : {}), ...(emailTheme ? { theme: emailTheme } : {}), ...(components ? { components, onMissingComponent: 'skip' as const } : {}) })
      .then((r) => live && setResult(r))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [design, data, withData, shownLanguage, tokenPrefix, customBlocks, components, emailTheme, themes]);

  useEffect(() => {
    if (tab !== 'template') return;
    let live = true;
    setTemplate(null);
    renderEmailInBrowser(design, { data: null, language: shownLanguage, templateLanguage: lang, customBlocks, ...(themes ? { themes } : {}), ...(emailTheme ? { theme: emailTheme } : {}), ...(components ? { components, onMissingComponent: 'skip' as const } : {}) })
      .then((r) => live && setTemplate(r))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [design, tab, lang, shownLanguage, customBlocks, components, emailTheme, themes]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const dialog = useDialogFocus<HTMLDivElement>();
  const shown = useMemo(() => {
    if (!result) return '';
    if (theme === 'dark') return darkHtml(result.html);
    if (theme === 'inverted') return invertedHtml(result.html);
    return result.html;
  }, [result, theme]);

  const copyText = tab === 'html' ? result?.html : tab === 'text' ? result?.text : tab === 'template' ? template?.html : undefined;

  return (
    <div className="mb-modal mb-scope" dir={uiDir} lang={uiLocale} onClick={onClose}>
      <div className="mb-modal-panel" role="dialog" aria-modal="true" aria-label={t('Preview')} ref={dialog.ref} onKeyDown={dialog.onKeyDown} onClick={(e) => e.stopPropagation()}>
        <div className="mb-modal-head">
          <div className="mb-segmented">
            {(['email', 'html', 'text', 'template'] as Tab[]).map((k) => (
              <button key={k} type="button" className={tab === k ? 'is-active' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>
                {t(TAB_LABELS[k])}
              </button>
            ))}
          </div>
          {tab === 'email' && (
            <>
              <div className="mb-segmented">
                <button type="button" className={device === 'desktop' ? 'is-active' : ''} aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')}>{t('Desktop')}</button>
                <button type="button" className={device === 'mobile' ? 'is-active' : ''} aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')}>{t('Mobile')}</button>
              </div>
              <div className="mb-segmented" title={t('Dark: the email\'s own dark colours (Apple Mail, iOS). Inverted: clients that flip colours themselves (Gmail app, Outlook.com).')}>
                <button type="button" className={theme === 'light' ? 'is-active' : ''} aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>{t('Light')}</button>
                <button type="button" className={theme === 'dark' ? 'is-active' : ''} aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>{t('Dark')}</button>
                <button type="button" className={theme === 'inverted' ? 'is-active' : ''} aria-pressed={theme === 'inverted'} onClick={() => setTheme('inverted')}>{t('Inverted')}</button>
              </div>
            </>
          )}
          {tab === 'template' && (
            <div className="mb-segmented">
              <button type="button" className={lang === 'liquid' ? 'is-active' : ''} aria-pressed={lang === 'liquid'} onClick={() => setLang('liquid')}>{t('Liquid')}</button>
              <button type="button" className={lang === 'handlebars' ? 'is-active' : ''} aria-pressed={lang === 'handlebars'} onClick={() => setLang('handlebars')}>{t('Handlebars')}</button>
            </div>
          )}
          {versions.length > 0 && (
            <select className="mb-input mb-preview-lang" aria-label={t('Language version')} value={shownLanguage ?? ''} onChange={(e) => setLanguage(e.target.value || null)}>
              <option value="">{t('{name} (main)', { name: languageName(design.body.lang || 'en', undefined, uiLocale) })}</option>
              {versions.map((c) => (
                <option key={c} value={c}>
                  {languageName(c, design.translations?.[c]?.name, uiLocale)}
                </option>
              ))}
            </select>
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
          <button type="button" className="mb-btn mb-modal-close" onClick={onClose}>
            {t('Close')}
          </button>
        </div>
        {result && (result.warnings.length > 0 || result.errors.length > 0) && (
          <div className="mb-warnings">
            {[...result.errors.map((e) => t('Error: {message}', { message: e })), ...result.warnings].map((w, i) => (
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
