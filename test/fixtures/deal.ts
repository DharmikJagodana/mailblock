/**
 * A realistic "quote" record: a deal with status, owner, dates, related
 * contacts and line-item children. Not tied to any data source.
 */
import type { DataItem, DataSchema, RenderData } from '../../src/data/types';

export const dealSchema: DataSchema = {
  name: 'Deals',
  childLabel: 'Line items',
  globals: [{ namespace: 'company', label: 'Company', keys: [{ key: 'name', label: 'Company name' }, { key: 'website', label: 'Website' }] }],
  fields: [
    { id: 'status', title: 'Stage', type: 'status' },
    { id: 'person', title: 'Owner', type: 'people' },
    { id: 'deal_value', title: 'Value', type: 'number' },
    { id: 'close_date', title: 'Close date', type: 'date' },
    { id: 'timeline', title: 'Project window', type: 'date_range' },
    { id: 'email', title: 'Client email', type: 'email' },
    { id: 'phone', title: 'Phone', type: 'phone' },
    { id: 'website', title: 'Website', type: 'link' },
    { id: 'priority', title: 'Priority', type: 'rating' },
    { id: 'signed', title: 'Contract signed', type: 'boolean' },
    { id: 'tags', title: 'Tags', type: 'tags' },
    { id: 'notes', title: 'Notes', type: 'long_text' },
    { id: 'progress', title: 'Progress', type: 'progress' },
    { id: 'files', title: 'Files', type: 'files' },
    { id: 'contacts', title: 'Contacts', type: 'relation' },
    { id: 'contact_emails', title: 'Contact emails', type: 'lookup' },
    { id: 'location', title: 'Office', type: 'location' },
    { id: 'created', title: 'Created', type: 'audit' },
  ],
  childFields: [
    { id: 'qty', title: 'Qty', type: 'number' },
    { id: 'price', title: 'Unit price', type: 'number' },
    { id: 'total', title: 'Total', type: 'number' },
    { id: 'line_status', title: 'Status', type: 'status' },
    { id: 'due', title: 'Due', type: 'date' },
  ],
  relations: {
    contacts: {
      name: 'Contacts',
      fields: [
        { id: 'role', title: 'Role', type: 'text' },
        { id: 'c_email', title: 'Email', type: 'email' },
      ],
    },
  },
};

const line = (id: string, name: string, qty: number, price: number, status: string, color: string, due: string, done = false): DataItem => ({
  id,
  name,
  fields: {
    qty: { id: 'qty', type: 'number', text: String(qty), number: qty },
    price: { id: 'price', type: 'number', text: String(price), number: price, symbol: '$', direction: 'left' },
    total: { id: 'total', type: 'number', text: String(qty * price), number: qty * price },
    line_status: { id: 'line_status', type: 'status', text: status, label: status, color, isDone: done },
    due: { id: 'due', type: 'date', text: due, date: due },
  },
});

export const dealItem: DataItem = {
  id: '555',
  name: 'Acme <Corp> renewal',
  url: 'https://crm.example.com/deals/555',
  group: { id: 'g1', title: 'Negotiation' },
  createdAt: '2026-11-02T08:30:00Z',
  creator: { id: '7', name: 'Dana Lee' },
  fields: {
    status: { id: 'status', type: 'status', text: 'Proposal sent', label: 'Proposal sent', color: '#fdab3d', isDone: false },
    person: { id: 'person', type: 'people', text: 'Dana Lee', people: [{ id: '7', name: 'Dana Lee', email: 'dana@example.com' }] },
    deal_value: { id: 'deal_value', type: 'number', text: '12500', number: 12500, symbol: '$', direction: 'left' },
    close_date: { id: 'close_date', type: 'date', text: '2026-12-31', date: '2026-12-31' },
    timeline: { id: 'timeline', type: 'date_range', text: '2027-01-05 - 2027-03-31', from: '2027-01-05', to: '2027-03-31' },
    email: { id: 'email', type: 'email', text: 'buyer@acme.test', email: 'buyer@acme.test' },
    phone: { id: 'phone', type: 'phone', text: '+971 50 000 0000', phone: '+971500000000' },
    website: { id: 'website', type: 'link', text: 'https://acme.test', url: 'https://acme.test', urlText: 'acme.test' },
    priority: { id: 'priority', type: 'rating', text: '4', rating: 4 },
    signed: { id: 'signed', type: 'boolean', text: '', checked: false },
    tags: { id: 'tags', type: 'tags', text: 'enterprise, renewal', tags: [{ name: 'enterprise', color: '#a25ddc' }, { name: 'renewal', color: '#579bfc' }] },
    notes: { id: 'notes', type: 'long_text', text: 'Line one\nLine <two>' },
    progress: { id: 'progress', type: 'progress', text: '60%', percent: 60 },
    files: { id: 'files', type: 'files', text: 'quote.pdf', files: [{ name: 'quote.pdf', url: 'https://files.test/quote.pdf' }, { name: 'logo.png', url: 'https://files.test/logo.png', isImage: true }] },
    contacts: { id: 'contacts', type: 'relation', text: 'Sam Buyer, Ria Finance', linkedItemIds: ['c1', 'c2'] },
    contact_emails: { id: 'contact_emails', type: 'lookup', text: 'sam@acme.test, ria@acme.test', mirrored: [{ itemId: 'c1', text: 'sam@acme.test' }, { itemId: 'c2', text: 'ria@acme.test' }] },
    location: { id: 'location', type: 'location', text: 'Dubai Marina, Dubai, UAE', address: 'Dubai Marina, Dubai, UAE' },
    created: { id: 'created', type: 'audit', text: '2026-11-02 08:30', at: '2026-11-02T08:30:00Z', by: { id: '7', name: 'Dana Lee' } },
  },
  children: [
    line('s1', 'Platform licence', 10, 900, 'Done', '#00c875', '2026-12-20', true),
    line('s2', 'Onboarding', 1, 2500, 'Working on it', '#fdab3d', '2027-01-10'),
    line('s3', 'Premium support', 12, 125, 'Stuck', '#e2445c', '2027-01-15'),
  ],
  related: {
    contacts: [
      { id: 'c1', name: 'Sam Buyer', fields: { role: { id: 'role', type: 'text', text: 'Procurement' }, c_email: { id: 'c_email', type: 'email', text: 'sam@acme.test', email: 'sam@acme.test' } } },
      { id: 'c2', name: 'Ria Finance', fields: { role: { id: 'role', type: 'text', text: 'CFO' }, c_email: { id: 'c_email', type: 'email', text: 'ria@acme.test', email: 'ria@acme.test' } } },
    ],
  },
};

export const renderData: RenderData = {
  item: dealItem,
  globals: { company: { name: 'Baruzo Demo', website: 'https://example.com' } },
  locale: 'en-US',
  timezone: 'Asia/Dubai',
};
