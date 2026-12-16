/**
 * Feature demos: each opens the editor on an email built to show one thing,
 * with notes on what to try. Nothing here is saved unless you copy it into
 * your templates.
 */
import type { DataSchema, RenderData } from '../../src/data/types';
import { importUnlayerDesign } from '../../src/importers/unlayer';
import { createBlock, createDesign, createRow } from '../../src/schema/defaults';
import type { EmailDesign } from '../../src/schema/types';
import { demoDesign } from '../../playground/demo';
import { seedDemoLibrary } from '../../playground/library';
import { withVersions } from '../../playground/versions';
import { renderDataHe } from '../../test/fixtures/deal-he';
import unlayerSample from '../../test/fixtures/unlayer-base-design.json';
import { dealSchema, imageUrl, sampleData } from './shared';
import type { Library } from './store';

export interface FeatureSetup {
  design: EmailDesign;
  data?: RenderData | null;
  schema?: DataSchema | null;
  /** Language version shown on the canvas when it opens. */
  language?: string;
  /** The editor's own language; "pick" shows a language switcher on the page. */
  uiLocale?: string | 'pick';
  /** Panel to open once the editor is ready. */
  open?: 'check' | 'languages' | 'data' | 'preview';
  previewLanguage?: string;
  previewScheme?: 'light' | 'dark' | 'inverted';
}

export interface Feature {
  slug: string;
  title: string;
  summary: string;
  /** Short label on the card. */
  tag: string;
  tryThis: string[];
  docs: string;
  build: (lib: Library) => Promise<FeatureSetup>;
}

/** The quote email linked to the shared header, footer and theme in the browser database. */
async function linkedQuote(lib: Library) {
  const t = await lib.getTemplate('quote');
  const v = t && (await lib.getTemplateVersion('quote', t.latestVersion));
  if (v) return v.design;
  return withVersions(await seedDemoLibrary(lib, 'quote', 'Quote with live data'));
}

const row = (...blocks: ReturnType<typeof createBlock>[]) => {
  const r = createRow([1]);
  r.props.padding = '12px 24px';
  r.columns[0].blocks = blocks;
  return r;
};

function designOf(subject: string, preheader: string, rows: EmailDesign['rows'], bg = '#f2f4f7'): EmailDesign {
  const d = createDesign();
  d.body.backgroundColor = bg;
  d.body.preheader = preheader;
  d.meta = { ...(d.meta ?? {}), subject };
  d.rows = rows;
  return d;
}

export const FEATURES: Feature[] = [
  {
    slug: 'languages',
    title: 'One email, many languages',
    tag: 'Languages',
    summary: 'Each language keeps its own words, links and images, while layout and data stay shared. Right-to-left languages mirror the layout on their own.',
    tryThis: [
      'Pick עברית or العربية in the language menu at the top: the canvas mirrors and you type straight into that version.',
      'Open Languages to see what is still to translate, export a file for a translator and import it back.',
      'Open Preview and switch the language there: each reader gets their own version, dates and numbers included.',
    ],
    docs: 'guide/languages',
    build: async (lib) => ({ design: await linkedQuote(lib), data: sampleData, schema: dealSchema, language: 'he', open: 'languages' }),
  },
  {
    slug: 'hebrew',
    title: 'A fully Hebrew email',
    tag: 'Right to left',
    summary: 'The quote written in Hebrew with Hebrew customer data: shekels, Hebrew dates and names, and a Latin brand name inside Hebrew text.',
    tryThis: [
      'Open Preview, then Mobile and Dark: the table, cards and countdown all read right to left.',
      'Click a date on the canvas to change its format; Hebrew month names come from the reader’s locale.',
      'Download the HTML and open it in any mail app.',
    ],
    docs: 'guide/languages',
    build: async (lib) => ({ design: await linkedQuote(lib), data: renderDataHe, schema: dealSchema, language: 'he', uiLocale: 'he', previewLanguage: 'he' }),
  },
  {
    slug: 'editor-language',
    title: 'The editor speaks your language',
    tag: 'Editor UI',
    summary: 'The editor opens in the browser’s language and flips to right to left for Arabic and Hebrew. Pick another language here to compare.',
    tryThis: ['Switch between the languages above the editor.', 'Notice that the email keeps its own language: only the editor changes.'],
    docs: 'guide/config',
    build: async () => ({ design: demoDesign(), data: sampleData, schema: dealSchema, uiLocale: 'pick' }),
  },
  {
    slug: 'data',
    title: 'Your data in every email',
    tag: 'Data',
    summary: 'Merge tags, data fields, statuses, dates and money from one record. Each reader sees their own values, in their own format.',
    tryThis: [
      'Turn on Sample data in the top bar to see real values on the canvas.',
      'Click a chip such as Close date in the text to choose how the date shows.',
      'Open “Data this email needs” to see every field the email reads.',
    ],
    docs: 'guide/data',
    build: async () => ({ design: demoDesign(), data: sampleData, schema: dealSchema, open: 'data' }),
  },
  {
    slug: 'repeating',
    title: 'Tables and cards that repeat',
    tag: 'Repeating rows',
    summary: 'One row in the editor becomes one row per line item, with totals, filters and sorting. A group of rows can repeat as a card per item.',
    tryThis: ['Select the Line items table and add a column or a total.', 'In Layers, open “Product card”: three rows repeat for every item.', 'Add a filter so only items that are not done show.'],
    docs: 'guide/data',
    build: async () => ({ design: demoDesign(), data: sampleData, schema: dealSchema }),
  },
  {
    slug: 'countdown',
    title: 'Countdown timers',
    tag: 'Countdown',
    summary: 'A countdown worked out when the email is sent, or a live animated image from your own server. Labels follow the reader’s language.',
    tryThis: ['Select the timer and change its end time, colours or labels.', 'Set the end time to a date field such as {{item.close_date}}.', 'Preview in another language: the labels translate themselves.'],
    docs: 'guide/rendering',
    build: async () => ({
      design: designOf('Last chance: 20% off ends soon', 'The sale ends Sunday at midnight', [
        row(
          createBlock('heading', { html: 'The winter sale ends soon', align: 'center', fontSize: 28 }),
          createBlock('text', { html: '<p>Everything is 20% off until Sunday at midnight. After that, prices go back to normal.</p>', align: 'center' }),
          createBlock('timer', { endAt: new Date(Date.now() + 3 * 86400e3).toISOString().slice(0, 16), fontSize: 30, digitBackground: '#7c3aed' }),
          createBlock('button', { text: 'Shop the sale', href: 'https://example.com/sale', buttonColor: '#7c3aed', fontSize: 16 })
        ),
      ]),
    }),
  },
  {
    slug: 'themes',
    title: 'Themes and brand colours',
    tag: 'Themes',
    summary: 'Colours, fonts and spacing come from a versioned theme. Change the theme once and every email that uses it follows.',
    tryThis: ['Open Email settings and switch the Acme theme between v1 (purple) and v2 (teal).', 'Pick a block and choose a theme style instead of fixed colours.', 'Change brand colours for this email only.'],
    docs: 'guide/themes',
    build: async (lib) => ({ design: await linkedQuote(lib), data: sampleData, schema: dealSchema }),
  },
  {
    slug: 'components',
    title: 'Shared headers and footers',
    tag: 'Components',
    summary: 'Save rows once and use them everywhere. Each use follows a version or a tag such as stable, and brand rows can be locked.',
    tryThis: ['Select the header: it is a shared part on “stable” (v1). Switch it to the latest version.', 'Try to edit the locked footer.', 'Select a few rows and save them as a new shared part.'],
    docs: 'guide/components',
    build: async (lib) => ({ design: await linkedQuote(lib), data: sampleData, schema: dealSchema }),
  },
  {
    slug: 'checks',
    title: 'Checks before you send',
    tag: 'Quality',
    summary: 'Accessibility, broken links, merge tags, Gmail’s size limit and what each mail app supports, checked as you edit.',
    tryThis: ['Read the problems in the Check panel and click one to jump to it.', 'Fix the image’s alt text and the button link, and watch the list shrink.', 'Open Preview to see Outlook and Gmail notes per client.'],
    docs: 'guide/rendering',
    build: async () => ({
      design: designOf('', '', [
        row(
          createBlock('image', { src: imageUrl('sample-photo.jpg'), alt: 'IMG_2041.png', width: 560 }),
          createBlock('heading', { html: 'Big news', level: 3 }),
          createBlock('text', { html: '<p style="color:#b5b5b5">This grey text is hard to read on white. Also {{item.nmae}} is misspelled and <a href="">this link</a> goes nowhere.</p>', fontSize: 11 }),
          createBlock('button', { text: 'Click here', href: '' })
        ),
      ]),
      data: sampleData,
      schema: dealSchema,
      open: 'check',
    }),
  },
  {
    slug: 'custom-blocks',
    title: 'Your own blocks',
    tag: 'Plugins',
    summary: 'Add block types with their own fields and HTML. This promo code block is about 20 lines of code.',
    tryThis: ['Drag “Promo code” from the Blocks list into the email.', 'Change its code and colour in the settings panel.', 'Use a merge tag in its note.'],
    docs: 'guide/config',
    build: async () => ({
      design: designOf('A little thank-you', 'Here is 10% off your next order', [
        row(
          createBlock('heading', { html: 'Thanks for being with us', align: 'center' }),
          createBlock('text', { html: '<p>Here is a code for your next order.</p>', align: 'center' }),
          createBlock('custom', { kind: 'promo-code', values: { title: 'Your discount code', code: 'THANKS10', note: 'Valid until {{item.close_date}}', color: '#0f766e' } })
        ),
      ]),
      data: sampleData,
      schema: dealSchema,
    }),
  },
  {
    slug: 'dark-mode',
    title: 'Dark mode that stays readable',
    tag: 'Dark mode',
    summary: 'Pick your own dark colours for Apple Mail and iOS, and check how Gmail and Outlook invert the rest.',
    tryThis: ['Open Preview and choose Dark, then Inverted.', 'In Email settings, change the dark mode colours.', 'Run Check: contrast is checked in both modes.'],
    docs: 'guide/rendering',
    build: async () => ({ design: demoDesign(), data: sampleData, schema: dealSchema, open: 'preview', previewScheme: 'dark' }),
  },
  {
    slug: 'unlayer',
    title: 'Bring designs from Unlayer',
    tag: 'Import',
    summary: 'Unlayer JSON designs import into editable rows and blocks, so you can switch editors without redrawing your emails.',
    tryThis: ['Click any block: it is a normal mailblocks block now.', 'Check the result in Preview on mobile.', 'Save it to your templates and keep editing.'],
    docs: 'guide/unlayer',
    build: async () => ({ design: importUnlayerDesign(unlayerSample as never).design }),
  },
];
