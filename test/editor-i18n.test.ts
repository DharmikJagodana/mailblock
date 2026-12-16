import { describe, expect, it } from 'vitest';
import { EDITOR_MESSAGES } from '../src/editor/messages';
import { BUILT_IN_LOCALES, builtInFor, createEditorI18n, localeDirection } from '../src/editor/i18n';
import { resolveConfig } from '../src/editor/config';

const placeholders = (s: string) => (s.match(/\{\{?[\w.]+\}?\}/g) ?? []).sort();

describe('built-in editor translations', () => {
  for (const [code, load] of Object.entries(BUILT_IN_LOCALES)) {
    it(`${code} translates every string and keeps its placeholders`, async () => {
      const msgs = (await load()).default;
      const missing = EDITOR_MESSAGES.filter((k) => !msgs[k]?.trim());
      expect(missing, `${code} is missing`).toEqual([]);
      const broken = EDITOR_MESSAGES.filter((k) => JSON.stringify(placeholders(k)) !== JSON.stringify(placeholders(msgs[k])));
      expect(broken, `${code} changes placeholders in`).toEqual([]);
    });
  }
});

describe('editor locale', () => {
  it('reads direction from the locale', () => {
    expect(localeDirection('ar-AE')).toBe('rtl');
    expect(localeDirection('he')).toBe('rtl');
    expect(localeDirection('fa-IR')).toBe('rtl');
    expect(localeDirection('de-CH')).toBe('ltr');
    expect(localeDirection(undefined)).toBe('ltr');
  });

  it('falls back from region to language to English', () => {
    expect(builtInFor('ar-AE')).toBe('ar');
    expect(builtInFor('he-IL')).toBe('he');
    expect(builtInFor('iw-IL')).toBe('he');
    expect(builtInFor('xx')).toBe(null);
    const i18n = createEditorI18n('pt-BR', { pt: { Undo: 'Desfazer' } });
    expect(i18n.t('Undo')).toBe('Desfazer');
    expect(i18n.t('Redo', { defaultValue: 'Redo' })).toBe('Redo');
  });

  it('lets config.locales and config.messages win over built-in text', () => {
    const cfg = resolveConfig({ locale: 'ar', locales: { ar: { Undo: 'رجوع' } }, messages: { Redo: 'إعادة!' } }, { ar: { Undo: 'تراجع', Redo: 'إعادة', Check: 'فحص' } });
    expect(cfg.dir).toBe('rtl');
    expect(cfg.t('Undo')).toBe('رجوع');
    expect(cfg.t('Redo')).toBe('إعادة!');
    expect(cfg.t('Check')).toBe('فحص');
    expect(cfg.t('{n} columns', { n: 3 })).toBe('3 columns');
    expect(resolveConfig({ dir: 'rtl' }).dir).toBe('rtl');
  });
});

describe('the editor follows the browser language', () => {
  it('picks the first browser language it has a translation for', async () => {
    const { browserLocale } = await import('../src/editor/i18n');
    expect(browserLocale([], ['ja-JP', 'de-AT', 'en'])).toBe('de-AT');
    expect(browserLocale([], ['ar-AE'])).toBe('ar-AE');
    expect(browserLocale([], ['ja-JP', 'ko'])).toBe('en');
    expect(browserLocale(['pt-BR'], ['pt-BR', 'en'])).toBe('pt-BR');
    expect(browserLocale([], [])).toBe('en');
  });
});
