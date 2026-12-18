import type { EmailDesign } from "../src/types/design";
import { createBlock, createDesign, createRow, defaultRepeaterColumn } from '../src/schema/defaults';
import { AggregateFn, Align, ConditionMatch, ConditionOp, FieldRenderer, LabelPosition, NumberStyle, RepeaterLayout, TextAlign } from "../src/types/enums";

/** A quote email that shows the data features: fields, a repeating table with totals, a list, a condition. */
export function demoDesign(): EmailDesign {
  const d = createDesign();
  d.body.backgroundColor = '#eef1f6';
  d.body.preheader = 'Your quote for {{item.name}} is ready';
  d.meta = { ...(d.meta ?? {}), subject: 'Your quote for {{item.name}}' };

  const header = createRow([1]);
  header.props.contentBackgroundColor = '#1e2a4a';
  header.props.padding = '20px 24px';
  header.columns[0].blocks = [
    createBlock('heading', { html: '{{company.name}}', level: 3, fontSize: 18, color: '#ffffff', align: TextAlign.Left }),
  ];

  const intro = createRow([1]);
  intro.props.padding = '28px 24px 8px';
  intro.columns[0].blocks = [
    createBlock('heading', { html: 'Your quote is ready', fontSize: 26 }),
    createBlock('text', { html: '<p>Hi there, here is the quote for <strong>{{item.name}}</strong>. It was prepared by {{item.person}} and is valid until {{item.close_date}}.</p>' }),
    createBlock('timer', { endAt: '{{item.close_date}}', timezone: 'Asia/Dubai', fontSize: 26 }),
  ];

  const facts = createRow([1, 1]);
  facts.props.padding = '8px 24px';
  facts.columns[0].blocks = [
    createBlock('field', { path: 'status', label: 'Stage', labelPosition: LabelPosition.Top }),
    createBlock('field', { path: 'timeline', label: 'Project window', labelPosition: LabelPosition.Top }),
  ];
  facts.columns[1].blocks = [
    createBlock('field', { path: 'deal_value', label: 'Quote value', labelPosition: LabelPosition.Top, fontSize: 20, fontWeight: 700 }),
    createBlock('field', { path: 'progress', label: 'Progress', labelPosition: LabelPosition.Top }),
  ];

  const lines = createRow([1]);
  lines.props.padding = '16px 24px';
  const rep = createBlock('repeater');
  rep.props.columns = [
    defaultRepeaterColumn('name', 'Item'),
    { ...defaultRepeaterColumn('qty', 'Qty'), align: Align.Center, width: 12 },
    { ...defaultRepeaterColumn('price', 'Unit price'), align: Align.Right, renderer: FieldRenderer.Number, format: { numberStyle: NumberStyle.Currency } },
    { ...defaultRepeaterColumn('total', 'Total'), align: Align.Right, renderer: FieldRenderer.Number, format: { numberStyle: NumberStyle.Currency }, aggregate: AggregateFn.Sum },
    { ...defaultRepeaterColumn('line_status', 'Status'), hideOnMobile: true },
  ];
  rep.props.showTotals = true;
  rep.props.headerBackground = '#f1f4fa';
  rep.props.headerColor = '#1e2a4a';
  lines.columns[0].blocks = [createBlock('heading', { html: 'Line items', level: 3, fontSize: 18 }), rep];

  const contacts = createRow([1]);
  contacts.props.padding = '8px 24px 16px';
  const list = createBlock('repeater', {
    source: { kind: 'related', field: 'contacts' },
    layout: RepeaterLayout.List,
    listTemplate: '{{item.name}} ({{item.role}}), {{item.c_email}}',
  });
  contacts.columns[0].blocks = [createBlock('heading', { html: 'Your contacts', level: 3, fontSize: 18 }), list];

  const unsigned = createRow([1]);
  unsigned.props.padding = '8px 24px 28px';
  unsigned.condition = { match: ConditionMatch.All, rules: [{ path: 'signed', op: ConditionOp.Empty, value: '' }] };
  unsigned.columns[0].blocks = [
    createBlock('button', { text: 'Review and sign', href: '{{item.url}}', buttonColor: '#3b5bdb' }),
  ];

  const footer = createRow([1]);
  footer.locked = true;
  footer.name = 'Brand footer';
  header.locked = true;
  header.name = 'Brand header';
  footer.props.contentBackgroundColor = '#f7f8fb';
  footer.props.padding = '16px 24px 24px';
  footer.columns[0].blocks = [
    createBlock('social', {}),
    createBlock('text', { html: '<p>{{company.name}} · {{company.website}}</p>', fontSize: 12, color: '#6b7280', align: TextAlign.Center }),
  ];

  // A repeating group: three rows per line item.
  const pTitle = createRow([1]);
  pTitle.props.padding = '16px 24px 4px';
  pTitle.props.contentBackgroundColor = '#f7f9fc';
  pTitle.columns[0].blocks = [createBlock('field', { path: 'name', fontSize: 17, fontWeight: 700 })];
  const pDetails = createRow([1, 1, 1]);
  pDetails.props.padding = '4px 24px';
  pDetails.props.contentBackgroundColor = '#f7f9fc';
  pDetails.columns[0].blocks = [createBlock('field', { path: 'qty', label: 'Quantity', labelPosition: LabelPosition.Top })];
  pDetails.columns[1].blocks = [createBlock('field', { path: 'price', label: 'Unit price', labelPosition: LabelPosition.Top, renderer: FieldRenderer.Number, format: { numberStyle: NumberStyle.Currency } })];
  pDetails.columns[2].blocks = [createBlock('field', { path: 'due', label: 'Due', labelPosition: LabelPosition.Top })];
  const pStatus = createRow([1]);
  pStatus.props.padding = '4px 24px 16px';
  pStatus.props.contentBackgroundColor = '#f7f9fc';
  pStatus.columns[0].blocks = [createBlock('field', { path: 'line_status', label: 'Status', labelPosition: LabelPosition.Left })];
  const perItemTitle = createRow([1]);
  perItemTitle.props.padding = '16px 24px 8px';
  perItemTitle.columns[0].blocks = [createBlock('heading', { html: 'Each item in detail', level: 3, fontSize: 18 })];

  d.body.darkMode = { backgroundColor: '#0f1420', contentBackgroundColor: '#1a2133', textColor: '#e6e9f0', linkColor: '#8ab4f8' };
  d.rows = [header, intro, facts, lines, perItemTitle, pTitle, pDetails, pStatus, contacts, unsigned, footer];
  d.groups = {
    products: { id: 'products', name: 'Product card', repeat: { source: { kind: 'children' }, filter: null, sort: null, limit: 0, moreText: '' }, gap: 12 },
  };
  [pTitle, pDetails, pStatus].forEach((r) => (r.group = 'products'));
  return d;
}
