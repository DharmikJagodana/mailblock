/**
 * The stress-test email: every block type, most of their options, every row
 * layout and every data feature in one realistic quote email. It is the
 * hardest case for the renderer and for mail apps, and the samples run it in
 * every language at phone, tablet and desktop widths.
 */
import { createBlock, createDesign, createRow, defaultRepeaterColumn } from '../../src/schema/defaults';
import type { Block, EmailDesign, RepeatSpec, Row } from '../../src/schema/types';
import type { CustomBlockRenderer } from '../../src/render/toMjml';

const repeat = (source: RepeatSpec['source'], extra: Partial<RepeatSpec> = {}): RepeatSpec => ({ source, filter: null, sort: null, limit: 0, moreText: '', ...extra });
const hide = <T extends Block | Row>(node: T, on: 'mobile' | 'desktop'): T => ({ ...node, hideOn: on });

/** The promo-code plugin block: a padded, bordered table cell (Outlook for Windows pads only table cells). */
export const STRESS_BLOCKS: Record<string, CustomBlockRenderer> = {
  'promo-code': {
    toHtml: (v, ctx) =>
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>` +
      `<td align="center" style="border:2px dashed ${ctx.resolve(v.color)};border-radius:8px;padding:16px;text-align:center;">` +
      `<div style="font-size:13px;color:#4b5563;">${ctx.resolve(v.title)}</div>` +
      `<div style="font-size:26px;line-height:34px;font-weight:700;letter-spacing:3px;color:${ctx.resolve(v.color)};margin:6px 0;">${ctx.resolve(v.code)}</div>` +
      `<div style="font-size:12px;color:#4b5563;">${ctx.resolve(v.note)}</div></td></tr></table>`,
  },
};

/**
 * @param image Turns a picture's file name (logo-white.png, hero-office.jpg,
 * avatar.png, feature-1.jpg to feature-3.jpg) into its URL.
 */
export function stressDesign(image: (name: string) => string = (name) => `https://images.example.com/${name}`): EmailDesign {
  const d = createDesign();
  d.meta = { subject: 'Your quote for {{item.name}} is ready' };
  d.body = {
    ...d.body,
    width: 640,
    lang: 'en-US',
    backgroundColor: '#eef1f6',
    fontFamily: 'Inter, Arial, Helvetica, sans-serif',
    webFonts: [{ name: 'Inter', url: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap' }],
    linkColor: '#3b5bdb',
    preheader: 'Prices, line items, contacts and the next steps, all in one place.',
    darkMode: { backgroundColor: '#0f1420', contentBackgroundColor: '#1a2133', textColor: '#e6e9f0', linkColor: '#8ab4f8' },
  };

  // 1. A slim announcement bar across the whole window.
  const bar = createRow([1], [[createBlock('text', { html: '<p>Holiday hours: our team replies within one working day until 2 January.</p>', fontSize: 12, align: 'center', color: '#ffffff', padding: '6px 16px' })]]);
  bar.props.backgroundColor = '#3b5bdb';
  bar.props.contentBackgroundColor = '#3b5bdb';
  bar.name = 'Announcement bar';

  // 2. Header: logo on the left, a menu on the right, on a dark band.
  const header = createRow([1, 2], [
    [createBlock('image', { src: image('logo-white.png'), alt: '{{company.name}}', width: 120, align: 'left', href: '{{company.website}}', padding: '18px 16px' })],
    [createBlock('menu', { items: [{ text: 'Products', href: 'https://example.com/products' }, { text: 'Pricing', href: 'https://example.com/pricing' }, { text: 'Help', href: 'https://example.com/help' }], align: 'right', color: '#ffffff', padding: '18px 16px' })],
  ]);
  header.props.contentBackgroundColor = '#0b1020';
  header.columns.forEach((c) => (c.props.verticalAlign = 'middle'));
  header.name = 'Header';

  // 3. Hero on a background photo, with a dark fallback colour for blocked images.
  const hero = createRow([1], [[
    createBlock('heading', { html: 'Your quote is ready, {{item.person}}', level: 1, fontSize: 32, color: '#ffffff', align: 'center' }),
    createBlock('text', { html: '<p>Everything for <strong>{{item.name}}</strong> in one place. It stays valid until {{item.close_date | date: "long"}}.</p>', color: '#e6e9f0', align: 'center', fontSize: 16 }),
    createBlock('button', { text: 'Review the quote', href: '{{item.url}}', buttonColor: '#ffffff', textColor: '#0b1020', borderRadius: 24, fontSize: 16, innerPadding: '14px 32px' }),
  ]]);
  hero.props.backgroundImage = image('hero-office.jpg');
  hero.props.contentBackgroundColor = '#1e293b';
  hero.props.padding = '48px 24px';
  hero.name = 'Hero';

  // 4. A countdown to the close date, drawn with HTML.
  const countdown = createRow([1], [[
    createBlock('heading', { html: 'This price holds for', level: 2, fontSize: 18, align: 'center' }),
    createBlock('timer', { endAt: '{{item.close_date}}', timezone: 'Asia/Dubai', showSeconds: true, digitBackground: '#3b5bdb', align: 'center' }),
  ]]);
  countdown.props.padding = '24px 16px 8px';

  // 5. Key facts: three cards with their own colours, borders and corners.
  const card = (path: string, label: string, extra: Record<string, unknown> = {}) =>
    createBlock('field', { path, label, labelPosition: 'top', fontSize: 18, fontWeight: 700, align: 'center', ...extra });
  const facts = createRow([1, 1, 1], [
    [card('status', 'Stage', { renderer: 'pill' })],
    [card('deal_value', 'Value', { renderer: 'number', format: { numberStyle: 'currency' } })],
    [card('close_date', 'Close date', { renderer: 'date', format: { dateFormat: 'medium' } })],
  ]);
  facts.props.padding = '16px';
  facts.columns.forEach((c, i) => {
    c.props.backgroundColor = ['#f1f5ff', '#f0fdf4', '#fff7ed'][i];
    c.props.border = { width: 1, style: 'solid', color: ['#c7d2fe', '#bbf7d0', '#fed7aa'][i] };
    c.props.borderRadius = 10;
    c.props.padding = '8px';
  });

  // 6. Three small details that stay side by side on phones (no stacking; more would be too narrow on a 320px phone).
  const small = (path: string, label: string, extra: Record<string, unknown> = {}) => createBlock('field', { path, label, labelPosition: 'top', fontSize: 14, align: 'center', ...extra });
  const details = createRow([1, 1, 1], [
    [small('priority', 'Priority', { renderer: 'rating' })],
    [small('progress', 'Progress', { renderer: 'progress' })],
    [small('signed', 'Signed', { renderer: 'boolean', format: { trueText: 'Yes', falseText: 'Not yet' } })],
  ]);
  details.props.stackOnMobile = false;
  details.props.padding = '0 8px 8px';

  // 7. The line items as a table with totals; unit price and due date hide on phones, where five money columns don't fit.
  const total = { ...defaultRepeaterColumn('total', 'Total'), renderer: 'number' as const, format: { numberStyle: 'currency' as const }, align: 'right' as const, aggregate: 'sum' as const };
  const lines = createRow([1], [[
    createBlock('heading', { html: 'Line items', level: 2, fontSize: 20 }),
    createBlock('repeater', {
      source: { kind: 'children' },
      sort: { path: 'total', dir: 'desc' },
      columns: [
        { ...defaultRepeaterColumn('name', 'Item'), width: 34 },
        { ...defaultRepeaterColumn('qty', 'Qty'), align: 'right', aggregate: 'sum' },
        { ...defaultRepeaterColumn('price', 'Unit price'), renderer: 'number', format: { numberStyle: 'currency' }, align: 'right', hideOnMobile: true },
        { ...defaultRepeaterColumn('line_status', 'Status'), renderer: 'pill' },
        { ...defaultRepeaterColumn('due', 'Due'), renderer: 'date', format: { dateFormat: 'short' }, hideOnMobile: true },
        total,
      ],
      showTotals: true,
      totalsLabel: 'Total',
    }),
  ]]);
  lines.props.padding = '16px 8px';

  // 8. Each line item in detail: a repeating group of two rows per item.
  const pTitle = createRow([3, 1], [
    [createBlock('field', { path: 'name', fontSize: 16, fontWeight: 700 })],
    [createBlock('field', { path: 'line_status', renderer: 'pill', align: 'right' })],
  ]);
  pTitle.props.contentBackgroundColor = '#f7f9fc';
  pTitle.props.padding = '12px 16px 0';
  const pBody = createRow([1, 1, 1], [
    [createBlock('field', { path: 'qty', label: 'Quantity', labelPosition: 'left', fontSize: 13 })],
    [createBlock('field', { path: 'price', label: 'Unit price', labelPosition: 'left', renderer: 'number', format: { numberStyle: 'currency' }, fontSize: 13 })],
    [createBlock('field', { path: 'due', label: 'Due', labelPosition: 'left', renderer: 'date', format: { dateFormat: 'relative' }, fontSize: 13 })],
  ]);
  pBody.props.contentBackgroundColor = '#f7f9fc';
  pBody.props.padding = '0 16px 12px';
  pTitle.group = pBody.group = 'items';
  d.groups = { items: { id: 'items', name: 'Line item card', repeat: repeat({ kind: 'children' }, { limit: 2, moreText: 'and {{count}} more in the full quote' }), gap: 10 } };

  // 9. Contacts: a numbered list, and a card row repeated per contact.
  const contactsTitle = createRow([1], [[
    createBlock('heading', { html: 'Who is involved', level: 2, fontSize: 20 }),
    createBlock('repeater', { source: { kind: 'related', field: 'contacts' }, layout: 'list', listStyle: 'numbers', listTemplate: '{{item.name}}, {{item.role}}' }),
  ]]);
  contactsTitle.props.padding = '16px 8px 0';
  const contactCard = createRow([1, 3], [
    [createBlock('image', { src: image('avatar.png'), alt: '', decorative: true, width: 56, borderRadius: 28 })],
    [createBlock('field', { path: 'name', fontWeight: 700, padding: '10px 10px 0' }), createBlock('field', { path: 'c_email', renderer: 'link', fontSize: 13, padding: '0 10px 10px' })],
  ]);
  contactCard.repeat = repeat({ kind: 'related', field: 'contacts' });
  contactCard.columns.forEach((c) => (c.props.verticalAlign = 'middle'));
  contactCard.props.padding = '0 8px';

  // 10. Everything else on the deal, as labelled fields in two columns.
  const more = createRow([1, 1], [
    [
      createBlock('field', { path: 'person', label: 'Owner', labelPosition: 'left', renderer: 'person' }),
      createBlock('field', { path: 'timeline', label: 'Project window', labelPosition: 'left', renderer: 'dateRange' }),
      createBlock('field', { path: 'email', label: 'Email', labelPosition: 'left', renderer: 'link' }),
      createBlock('field', { path: 'phone', label: 'Phone', labelPosition: 'left' }),
      createBlock('field', { path: 'tags', label: 'Tags', labelPosition: 'left', renderer: 'chips' }),
    ],
    [
      createBlock('field', { path: 'website', label: 'Website', labelPosition: 'left', renderer: 'link', format: { linkText: 'Visit the site' } }),
      createBlock('field', { path: 'location', label: 'Office', labelPosition: 'left', renderer: 'address' }),
      createBlock('field', { path: 'files', label: 'Files', labelPosition: 'left' }),
      createBlock('field', { path: 'missing_field', label: 'Reference', labelPosition: 'left', fallback: 'Not set' }),
    ],
  ]);
  more.props.padding = '8px';

  // 11. Rich text, a static comparison table and a divider.
  const rich = createRow([1], [[
    createBlock('divider', { style: 'dashed', widthPercent: 60, thickness: 2, color: '#c7d2fe' }),
    createBlock('heading', { html: 'What is included', level: 2, fontSize: 20 }),
    createBlock('text', {
      html:
        '<p>Every plan comes with <strong>bold</strong>, <em>italic</em>, <u>underlined</u> and <span style="color:#b42318">coloured</span> text, and a <a href="https://example.com/terms">link to the terms</a>.</p>' +
        '<ul><li>Unlimited users</li><li>Single sign-on</li><li>Daily backups</li></ul>' +
        '<ol><li>Sign the quote</li><li>Meet your onboarding lead</li><li>Go live</li></ol>',
    }),
    createBlock('table', {
      headers: ['Feature', 'Standard', 'Premium'],
      rows: [
        ['Support hours', 'Business hours', '24/7'],
        ['Response time', '1 day', '<strong>1 hour</strong>'],
        ['Account manager', '&mdash;', 'Included'],
      ],
    }),
  ]]);
  rich.props.padding = '8px';

  // 12. A gallery: three linked, rounded images that stack on phones.
  const shot = (n: number, alt: string) => createBlock('image', { src: image(`feature-${n}.jpg`), alt, href: `https://example.com/features/${n}`, borderRadius: 8 });
  const gallery = createRow([1, 1, 1], [[shot(1, 'Dashboard overview')], [shot(2, 'Reports')], [shot(3, 'Mobile app')]]);
  gallery.props.padding = '8px';

  // 13. A video, custom HTML and the promo-code plugin block side by side.
  const media = createRow([1, 1], [
    [createBlock('video', { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', alt: 'Watch the two-minute product tour' })],
    [
      createBlock('custom', { kind: 'promo-code', values: { title: 'Sign this week and save', code: 'ACME10', note: 'Valid until {{item.close_date}}', color: '#3b5bdb' } }),
      createBlock('html', { html: '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:12px;background-color:#fef3c7;border-left:4px solid #f59e0b;font-size:14px;color:#78350f;">Prices exclude VAT. Payment terms: 30 days.</td></tr></table>' }),
    ],
  ]);
  media.props.padding = '8px';
  media.columns.forEach((c) => (c.props.verticalAlign = 'middle'));

  // 14. Shown only while the contract is unsigned; a phone-only and a desktop-only call to action.
  const sign = createRow([1], [[createBlock('button', { text: 'Review and sign', href: '{{item.url}}', buttonColor: '#3b5bdb', fullWidth: true, borderRadius: 8, border: { width: 2, style: 'solid', color: '#2b44b3' } })]]);
  sign.condition = { match: 'all', rules: [{ path: 'signed', op: 'empty', value: '' }] };
  sign.props.padding = '8px 24px';
  const signed = createRow([1], [[createBlock('text', { html: '<p>Thanks, the contract is signed.</p>', align: 'center' })]]);
  signed.condition = { match: 'all', rules: [{ path: 'signed', op: 'notEmpty', value: '' }] };
  const phoneOnly = hide(createRow([1], [[createBlock('button', { text: 'Open in the app', href: 'https://example.com/app', buttonColor: '#0b1020', align: 'center' })]]), 'desktop');
  const desktopOnly = createRow([1], [[hide(createBlock('text', { html: '<p>Prefer paper? <a href="https://example.com/quote.pdf">Download the PDF</a> to print it.</p>', align: 'center', fontSize: 13 }), 'mobile')]]);
  const gap = createRow([1], [[createBlock('spacer', { height: 16 })]]);

  // 15. Footer: social icons, a vertical menu and the legal text, on a muted band.
  const footer = createRow([2, 1], [
    [
      createBlock('social', { align: 'left', shape: 'rounded', icons: [{ network: 'linkedin', href: 'https://linkedin.com/company/example' }, { network: 'x', href: 'https://x.com/example' }, { network: 'youtube', href: 'https://youtube.com/@example' }, { network: 'email', href: 'hello@example.com' }] }),
      createBlock('text', { html: '<p>{{company.name}}, Dubai Marina, Dubai, UAE.<br>You get this email because you asked for a quote. <a href="https://example.com/unsubscribe">Unsubscribe</a>.</p>', fontSize: 12, color: '#4b5563' }),
    ],
    [createBlock('menu', { layout: 'vertical', separator: '', align: 'right', fontSize: 13, items: [{ text: 'Privacy', href: 'https://example.com/privacy' }, { text: 'Terms', href: 'https://example.com/terms' }, { text: 'Contact us', href: 'https://example.com/contact' }] })],
  ]);
  footer.props.contentBackgroundColor = '#f7f8fb';
  footer.props.padding = '16px 8px';
  footer.props.borderRadius = 0;
  footer.name = 'Footer';

  d.rows = [bar, header, hero, countdown, facts, details, lines, pTitle, pBody, contactsTitle, contactCard, more, rich, gallery, media, sign, signed, phoneOnly, desktopOnly, gap, footer];
  return d;
}
