/**
 * The demo quote with Hebrew data: Hebrew names, stages and line items, a
 * Latin brand name inside Hebrew text, shekel amounts and an Israeli locale.
 * Used with the demo's Hebrew version to check a fully Hebrew email.
 */
import type { DataItem, RenderData } from '../../src/data/types';
import { dealItem } from './deal';

const line = (id: string, name: string, qty: number, price: number, status: string, color: string, due: string, done = false): DataItem => ({
  id,
  name,
  fields: {
    qty: { id: 'qty', type: 'number', text: String(qty), number: qty },
    price: { id: 'price', type: 'number', text: String(price), number: price, symbol: '₪', direction: 'right' },
    total: { id: 'total', type: 'number', text: String(qty * price), number: qty * price },
    line_status: { id: 'line_status', type: 'status', text: status, label: status, color, isDone: done },
    due: { id: 'due', type: 'date', text: due, date: due },
  },
});

export const dealItemHe: DataItem = {
  ...dealItem,
  name: 'חידוש החוזה של Acme',
  group: { id: 'g1', title: 'משא ומתן' },
  creator: { id: '7', name: 'נועה לוי' },
  fields: {
    ...dealItem.fields,
    status: { id: 'status', type: 'status', text: 'הצעה נשלחה', label: 'הצעה נשלחה', color: '#fdab3d', isDone: false },
    person: { id: 'person', type: 'people', text: 'נועה לוי', people: [{ id: '7', name: 'נועה לוי', email: 'noa@example.com' }] },
    deal_value: { id: 'deal_value', type: 'number', text: '45000', number: 45000, symbol: '₪', direction: 'right' },
    phone: { id: 'phone', type: 'phone', text: '+972 50 000 0000', phone: '+972500000000' },
    location: { id: 'location', type: 'location', text: 'רוטשילד 1, תל אביב', address: 'רוטשילד 1, תל אביב' },
    contacts: { id: 'contacts', type: 'relation', text: 'אבי כהן, רינה מזרחי', linkedItemIds: ['c1', 'c2'] },
  },
  children: [
    line('s1', 'רישיון לפלטפורמה', 10, 3200, 'הושלם', '#00c875', '2026-12-20', true),
    line('s2', 'הטמעה', 1, 9000, 'בעבודה', '#fdab3d', '2027-01-10'),
    line('s3', 'תמיכת פרימיום', 12, 450, 'תקוע', '#e2445c', '2027-01-15'),
  ],
  related: {
    contacts: [
      { id: 'c1', name: 'אבי כהן', fields: { role: { id: 'role', type: 'text', text: 'רכש' }, c_email: { id: 'c_email', type: 'email', text: 'avi@acme.test', email: 'avi@acme.test' } } },
      { id: 'c2', name: 'רינה מזרחי', fields: { role: { id: 'role', type: 'text', text: 'סמנכ״לית כספים' }, c_email: { id: 'c_email', type: 'email', text: 'rina@acme.test', email: 'rina@acme.test' } } },
    ],
  },
};

export const renderDataHe: RenderData = {
  item: dealItemHe,
  globals: { company: { name: 'ברוזו דמו', website: 'https://example.com' } },
  locale: 'he-IL',
  timezone: 'Asia/Jerusalem',
  currency: 'ILS',
};
