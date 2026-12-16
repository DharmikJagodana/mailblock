/**
 * Every sample email (the starters, the playground demo, an Unlayer import
 * and one with every block type), each with German, Arabic and Japanese
 * versions, for checks that the rendered HTML holds up in each language.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { addLanguage, setTranslation, textOnly, translatableFields } from '../../src/api/translations';
import { DEFAULT_STARTERS } from '../../src/editor/Starter';
import { importUnlayerDesign } from '../../src/importers/unlayer';
import { createBlock, createDesign, createRow } from '../../src/schema/defaults';
import type { BlockType, EmailDesign, Row } from '../../src/schema/types';
import type { RenderData } from '../../src/data/types';
import { demoDesign } from '../../playground/demo';
import { withVersions } from '../../playground/versions';
import { dealSchema, renderData } from './deal';
import { renderDataHe } from './deal-he';
import { STRESS_BLOCKS, stressDesign } from './stress';
import type { CustomBlockRenderer } from '../../src/render/toMjml';

/** One sentence per language stands in for a translator: long German words, right-to-left Arabic and Hebrew, Japanese without spaces. */
export const SAMPLE_SENTENCES: Record<string, string> = {
  de: 'Ihre Bestellung wurde erfolgreich bearbeitet und wird bald versendet',
  ar: 'تمت معالجة طلبك بنجاح وسيتم شحنه قريبًا',
  ja: 'ご注文は正常に処理され、まもなく発送されます',
  he: 'ההזמנה שלכם עובדה בהצלחה ותישלח בקרוב',
};

/** Languages written right to left, among the sample languages. */
export const RTL_SAMPLE_LANGUAGES = ['ar', 'he'];
export const SAMPLE_LANGUAGES = ['en', ...Object.keys(SAMPLE_SENTENCES)];

function withLanguages(d: EmailDesign): EmailDesign {
  let out = d;
  for (const [lang, sentence] of Object.entries(SAMPLE_SENTENCES)) {
    out = addLanguage(out, { language: lang }).design;
    const content: Record<string, unknown> = {};
    for (const f of translatableFields(out)) {
      if (typeof f.value !== 'string' || !['text', 'richText'].includes(f.kind)) continue;
      if (!textOnly(f.value).replace(/\{\{[^}]+\}\}/g, '').trim()) continue;
      const tags = (f.value.match(/\{\{[^}]+\}\}/g) ?? []).join(' ');
      // Links keep working: rich text keeps its first link around the sentence.
      const link = f.kind === 'richText' ? /<a\s[^>]*>/i.exec(f.value)?.[0] : undefined;
      const s = `${sentence} ${tags}`.trim();
      content[f.key] = f.kind === 'richText' ? `<p>${link ? `${link}${s}</a>` : s}</p>` : s;
    }
    out = setTranslation(out, { language: lang, content }).design;
  }
  return out;
}

function design(rows: Row[], subject: string, preheader: string): EmailDesign {
  const d = createDesign();
  d.rows = rows;
  d.meta = { ...(d.meta ?? {}), subject };
  d.body.preheader = preheader;
  return d;
}

const EVERY: BlockType[] = ['heading', 'text', 'image', 'button', 'divider', 'spacer', 'social', 'menu', 'video', 'table', 'html', 'field', 'repeater', 'timer'];

export interface Sample {
  name: string;
  design: EmailDesign;
  data: RenderData | null;
  /** The languages to check it in; all sample languages when not set. */
  languages?: string[];
  /** Renderers for the plugin blocks the sample uses. */
  customBlocks?: Record<string, CustomBlockRenderer>;
}

export function samples(): Sample[] {
  const out: Sample[] = DEFAULT_STARTERS.map((s) => ({
    name: s.id,
    design: design(s.rows({ schema: dealSchema, tokenPrefix: 'item' }), s.name, `${s.description}.`),
    data: renderData,
  }));
  out.push({ name: 'demo', design: demoDesign(), data: renderData });
  const unlayer = JSON.parse(readFileSync(fileURLToPath(new URL('./unlayer-base-design.json', import.meta.url)), 'utf8'));
  out.push({ name: 'unlayer', design: importUnlayerDesign(unlayer).design, data: null });
  const every = design(
    [
      createRow([1], [EVERY.map((t) => (t === 'timer' ? createBlock(t, { endAt: '2030-01-01T12:00' }) : createBlock(t)))]),
      createRow([1, 1], [[createBlock('heading', { html: 'Left column' })], [createBlock('text', { html: '<p>Right column text.</p>' })]]),
    ],
    'Every block',
    'All block types in one email'
  );
  out.push({ name: 'every-block', design: every, data: renderData });
  // The stress test: every block, layout and data feature in one long email.
  out.push({ name: 'stress-test', design: stressDesign(), data: renderData, customBlocks: STRESS_BLOCKS });
  return [
    ...out.map((s) => ({ ...s, design: withLanguages(s.design) })),
    // The demo written in Hebrew by hand, with Hebrew data: shekels, Hebrew names and a Latin brand name inside Hebrew text.
    { name: 'demo-hebrew', design: withVersions(demoDesign()), data: renderDataHe, languages: ['he'] },
  ];
}
