/**
 * First-run data, written into the host's store. Built only with mailblock's
 * pure functions (`@mailblock/core/api` and `/schema`), the way a customer's
 * migration or fixtures script would.
 */
import * as api from '@mailblock/core/api';
import { createBlock, createRow, setSubject, type EmailDesign } from '@mailblock/core/schema';
import type { Db } from './store';

const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

function footerRow() {
  const row = createRow([1]);
  row.name = 'Brand footer';
  row.props.padding = '16px 24px 24px';
  row.columns[0].blocks = [
    createBlock('text', { html: '<p>Acme Inc · acme.example</p>', fontSize: 12, color: '#6b7280', align: 'center' as never }),
  ];
  return row;
}

function welcomeDesign(headline: string): EmailDesign {
  let d = api.createDesign({ body: { backgroundColor: '#eef1f6' } }).design;
  const hero = createRow([1]);
  hero.props.padding = '28px 24px 8px';
  hero.columns[0].blocks = [
    createBlock('heading', { html: headline, fontSize: 26 }),
    createBlock('text', { html: '<p>Hi {{item.name}}, thanks for joining. Here is how to get started.</p>' }),
    createBlock('button', { text: 'Open your account', href: 'https://acme.example/account' }),
  ];
  d.rows = [hero];
  d = setSubject(d, 'Welcome to Acme, {{item.name}}');
  return d;
}

/** German and Arabic versions of every translatable field we know about. */
function translate(d: EmailDesign, headline: string): EmailDesign {
  const [h, t, b] = d.rows[0].columns[0].blocks;
  d = api.addLanguage(d, { language: 'de', name: 'Deutsch' }).design;
  d = api.setTranslation(d, {
    language: 'de',
    content: {
      'email.subject': 'Willkommen bei Acme, {{item.name}}',
      [`${h.id}.html`]: headline.replace('Welcome aboard', 'Willkommen an Bord').replace('draft', 'Entwurf'),
      [`${t.id}.html`]: '<p>Hallo {{item.name}}, danke für die Anmeldung. So legen Sie los.</p>',
      [`${b.id}.text`]: 'Konto öffnen',
    },
  }).design;
  d = api.addLanguage(d, { language: 'ar', name: 'العربية' }).design;
  d = api.setTranslation(d, {
    language: 'ar',
    content: {
      'email.subject': 'مرحبًا بك في Acme يا {{item.name}}',
      [`${h.id}.html`]: 'مرحبًا بك',
      [`${t.id}.html`]: '<p>مرحبًا {{item.name}}، شكرًا لانضمامك.</p>',
    },
  }).design;
  return d;
}

export function seedInto(db: Db) {
  // Themes: two versions of "acme", tagged stable = v1, plus a dark "night" theme.
  db.themes.acme = {
    info: { id: 'acme', name: 'Acme brand', latestVersion: 2, tags: { stable: 1 }, updatedAt: at(600) },
    versions: [
      { themeId: 'acme', version: 1, createdAt: at(900), note: 'Navy', theme: { name: 'Acme', tokens: { color: { primary: '#1e3a8a', accent: '#f59e0b' }, radius: { md: 6 } } } },
      { themeId: 'acme', version: 2, createdAt: at(600), note: 'Teal rebrand', theme: { name: 'Acme', tokens: { color: { primary: '#0f766e', accent: '#f97316' }, radius: { md: 12 } } } },
    ],
  };
  db.themes.night = {
    info: { id: 'night', name: 'Night', latestVersion: 1, tags: {}, updatedAt: at(500) },
    versions: [{ themeId: 'night', version: 1, createdAt: at(500), theme: { name: 'Night', tokens: { color: { primary: '#a78bfa', accent: '#22d3ee' } }, dark: { color: { primary: '#c4b5fd' } } } }],
  };

  // A shared footer component, v1.
  const withFooter = api.createDesign().design;
  withFooter.rows = [footerRow()];
  const textId = withFooter.rows[0].columns[0].blocks[0].id;
  const content = api.componentFromRows(withFooter, { rowIds: [withFooter.rows[0].id], slots: [{ id: 'line', label: 'Footer line', blockId: textId, prop: 'html' }] });
  db.components['brand-footer'] = {
    info: { id: 'brand-footer', name: 'Brand footer', latestVersion: 1, tags: { stable: 1 }, updatedAt: at(800) },
    versions: [{ ...content, componentId: 'brand-footer', version: 1, createdAt: at(800), note: 'First version' }],
  };

  // "welcome": 45 versions, so the History panel has to page (20 at a time).
  let base = welcomeDesign('Welcome aboard');
  base = api.insertComponent(base, { componentId: 'brand-footer', version: 'stable' }).design;
  base = api.setTheme(base, { themeId: 'acme', version: 'stable' }).design;
  const versions = [];
  for (let n = 1; n <= 45; n++) {
    const headline = n === 45 ? 'Welcome aboard' : `Welcome aboard (draft ${n})`;
    let d = structuredClone(base);
    d.rows[0].columns[0].blocks[0].props = { ...d.rows[0].columns[0].blocks[0].props, html: headline };
    if (n >= 30) d = translate(d, headline); // languages arrive at v30
    versions.push({ templateId: 'welcome', version: n, design: d, createdAt: at(45 * 60 - n * 60), note: n === 30 ? 'Added German and Arabic' : n === 1 ? 'Created' : `Edit ${n}`, createdBy: n % 3 ? 'Dana' : 'Sam' });
  }
  db.templates.welcome = {
    info: { id: 'welcome', name: 'Welcome email', description: 'Three languages, a linked footer and a theme. 45 versions.', latestVersion: 45, tags: { live: 40 }, updatedAt: versions[44].createdAt, languages: ['de', 'ar'] },
    versions,
  };

  // "order-update": one version, French only.
  let order = welcomeDesign('Your order has shipped');
  order = setSubject(order, 'Order {{item.order_id}} has shipped');
  const [h] = order.rows[0].columns[0].blocks;
  order = api.addLanguage(order, { language: 'fr', name: 'Français' }).design;
  order = api.setTranslation(order, { language: 'fr', content: { 'email.subject': 'La commande {{item.order_id}} est expédiée', [`${h.id}.html`]: 'Votre commande est en route' } }).design;
  db.templates['order-update'] = {
    info: { id: 'order-update', name: 'Order shipped', description: 'English and French, no theme.', latestVersion: 1, tags: {}, updatedAt: at(30), languages: ['fr'] },
    versions: [{ templateId: 'order-update', version: 1, design: order, createdAt: at(30), note: 'Created' }],
  };
}
