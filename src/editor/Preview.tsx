import type { PreviewProps } from '../types/internal';
import type { RenderData } from "../types/data";
import type { EmailDesign } from "../types/design";
import type { EditorConfig } from "../types/editor";
import type { ComponentSource, ThemeSource } from "../types/library";
import type { CustomBlockRenderer, RenderResult } from "../types/render";
import type { ResolvedTheme } from "../types/theme";
import React, { useEffect, useMemo, useState } from 'react';
import { renderEmailLazily as renderEmailInBrowser } from '../render/lazy';
import { EditorContext } from './context';
import { ConfigContext, DEFAULT_RESOLVED_CONFIG, useIcon, useResolvedConfig, useT, useUiLocale } from './config';
import { languageName } from './langCodes';
import { useDialogFocus } from './dialog';
import { Device, EditorErrorSource, MissingComponentPolicy, PreviewScheme, PreviewTab, TemplateLanguage } from '../types/enums';
import { onTop } from './floating';


const TAB_LABELS: Record<PreviewTab, string> = { email: 'Email', html: 'HTML', text: 'Plain text', template: 'Template' };

/** Forces the email's own prefers-color-scheme rules on, as Apple Mail does in dark mode. */
function darkHtml(html: string): string {
  return html.replace(/@media\s*\(prefers-color-scheme:\s*dark\)/g, '@media all');
}

/** Approximates clients (Gmail app, Outlook.com) that invert colours themselves. */
function invertedHtml(html: string): string {
  const css = '<style>html{filter:invert(1) hue-rotate(180deg);background:#fff}img{filter:invert(1) hue-rotate(180deg)}</style>';
  return html.includes('</head>') ? html.replace('</head>', `${css}</head>`) : css + html;
}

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
  device: deviceProp = Device.Desktop,
  colorScheme = PreviewScheme.Light,
}: PreviewProps) {
  const t = useT();
  const [device, setDevice] = useState<Device>(deviceProp);
  const [theme, setTheme] = useState<PreviewScheme>(colorScheme);
  const editorCtx = React.useContext(EditorContext);
  const components = componentsProp ?? editorCtx?.components ?? null;
  const reportError = editorCtx?.reportError;
  data = data ?? null;
  const [withData, setWithData] = useState(!!data);
  const [result, setResult] = useState<RenderResult | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<PreviewTab>(PreviewTab.Email);
  const [lang, setLang] = useState<TemplateLanguage>(TemplateLanguage.Liquid);
  const [template, setTemplate] = useState<RenderResult | null>(null);
  const { locale: uiLocale, dir: uiDir } = useUiLocale();
  const versions = Object.keys(design.translations ?? {});
  const [language, setLanguage] = useState<string | null>(languageProp && design.translations?.[languageProp] ? languageProp : null);
  const shownLanguage = language && design.translations?.[language] ? language : null;

  useEffect(() => {
    let live = true;
    setResult(null);
    renderEmailInBrowser(design, { data: withData ? data : null, language: shownLanguage, tokenPrefix, customBlocks, ...(themes ? { themes } : {}), ...(emailTheme ? { theme: emailTheme } : {}), ...(components ? { components, onMissingComponent: MissingComponentPolicy.Skip } : {}) })
      .then((r) => live && setResult(r))
      .catch((e) => {
        if (!live) return;
        reportError?.(EditorErrorSource.Render, e);
        setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      live = false;
    };
  }, [design, data, withData, shownLanguage, tokenPrefix, customBlocks, components, emailTheme, themes]);

  useEffect(() => {
    if (tab !== PreviewTab.Template) return;
    let live = true;
    setTemplate(null);
    renderEmailInBrowser(design, { data: null, language: shownLanguage, templateLanguage: lang, customBlocks, ...(themes ? { themes } : {}), ...(emailTheme ? { theme: emailTheme } : {}), ...(components ? { components, onMissingComponent: MissingComponentPolicy.Skip } : {}) })
      .then((r) => live && setTemplate(r))
      .catch((e) => {
        if (!live) return;
        reportError?.(EditorErrorSource.Render, e);
        setError(e instanceof Error ? e.message : String(e));
      });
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
    if (theme === PreviewScheme.Dark) return darkHtml(result.html);
    if (theme === 'inverted') return invertedHtml(result.html);
    return result.html;
  }, [result, theme]);

  const copyText = tab === PreviewTab.Html ? result?.html : tab === PreviewTab.Text ? result?.text : tab === 'template' ? template?.html : undefined;

  return (
    <div className="mb-modal mb-scope" ref={onTop} dir={uiDir} lang={uiLocale} onClick={onClose}>
      <div className="mb-modal-panel" role="dialog" aria-modal="true" aria-label={t('Preview')} ref={dialog.ref} onKeyDown={dialog.onKeyDown} onClick={(e) => e.stopPropagation()}>
        <div className="mb-modal-head mb-preview-head">
          <div className="mb-segmented">
            {([PreviewTab.Email, PreviewTab.Html, PreviewTab.Text, PreviewTab.Template] as PreviewTab[]).map((k) => (
              <button key={k} type="button" className={tab === k ? 'is-active' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>
                {t(TAB_LABELS[k])}
              </button>
            ))}
          </div>
          {tab === PreviewTab.Email && (
            <>
              <div className="mb-segmented">
                <button type="button" className={device === Device.Desktop ? 'is-active' : ''} aria-pressed={device === Device.Desktop} onClick={() => setDevice(Device.Desktop)}>{t('Desktop')}</button>
                <button type="button" className={device === Device.Mobile ? 'is-active' : ''} aria-pressed={device === Device.Mobile} onClick={() => setDevice(Device.Mobile)}>{t('Mobile')}</button>
              </div>
              <div className="mb-segmented" title={t('Dark: the email\'s own dark colours (Apple Mail, iOS). Inverted: clients that flip colours themselves (Gmail app, Outlook.com).')}>
                <button type="button" className={theme === PreviewScheme.Light ? 'is-active' : ''} aria-pressed={theme === PreviewScheme.Light} onClick={() => setTheme(PreviewScheme.Light)}>{t('Light')}</button>
                <button type="button" className={theme === PreviewScheme.Dark ? 'is-active' : ''} aria-pressed={theme === PreviewScheme.Dark} onClick={() => setTheme(PreviewScheme.Dark)}>{t('Dark')}</button>
                <button type="button" className={theme === PreviewScheme.Inverted ? 'is-active' : ''} aria-pressed={theme === PreviewScheme.Inverted} onClick={() => setTheme(PreviewScheme.Inverted)}>{t('Inverted')}</button>
              </div>
            </>
          )}
          {tab === PreviewTab.Template && (
            <div className="mb-segmented">
              <button type="button" className={lang === TemplateLanguage.Liquid ? 'is-active' : ''} aria-pressed={lang === TemplateLanguage.Liquid} onClick={() => setLang(TemplateLanguage.Liquid)}>{t('Liquid')}</button>
              <button type="button" className={lang === TemplateLanguage.Handlebars ? 'is-active' : ''} aria-pressed={lang === TemplateLanguage.Handlebars} onClick={() => setLang(TemplateLanguage.Handlebars)}>{t('Handlebars')}</button>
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
          {data && tab !== PreviewTab.Template && (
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
          {result && tab === PreviewTab.Email && (
            <iframe
              title={t('Email preview')}
              className="mb-preview-frame"
              style={{ width: device === Device.Mobile ? 375 : '100%', colorScheme: theme === PreviewScheme.Light ? 'light' : 'dark' }}
              srcDoc={shown}
              sandbox="allow-popups allow-popups-to-escape-sandbox"
            />
          )}
          {result && tab === PreviewTab.Html && <textarea className="mb-code" readOnly value={result.html} />}
          {result && tab === PreviewTab.Text && <textarea className="mb-code mb-code-text" readOnly value={result.text} />}
          {tab === PreviewTab.Template &&
            (template ? (
              <textarea className="mb-code" readOnly value={template.html} />
            ) : (
              <div className="mb-muted mb-center">{t('Building {language} template…', { language: lang === TemplateLanguage.Liquid ? 'Liquid' : 'Handlebars' })}</div>
            ))}
        </div>
      </div>
    </div>
  );
}
