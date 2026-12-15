/**
 * The starter screen an empty email shows: a few ready-made layouts to begin
 * from, plus "Start blank". Hosts add their own with config.starters, or turn
 * it off with starters: false.
 */
import React from 'react';
import { createBlock, createRow } from '../schema/defaults';
import type { DataSchema } from '../data/types';
import type { Row } from '../schema/types';
import { useEditor } from './context';
import { useConfig, useIcon, useT } from './config';

export interface StarterTemplate {
  id: string;
  /** English name; translated through the editor's messages. */
  name: string;
  description?: string;
  icon?: React.ReactNode;
  /** The rows to begin with. Called each time, so ids stay unique. */
  rows: (ctx: { schema: DataSchema | null; tokenPrefix: string }) => Row[];
  /** Only offer it when there's a data schema (data-driven starters). */
  needsData?: boolean;
}

const p = (s: string) => `<p>${s}</p>`;

export const DEFAULT_STARTERS: StarterTemplate[] = [
  {
    id: 'announcement',
    name: 'Announcement',
    description: 'A heading, a short message and a button',
    rows: () => [
      createRow([1], [[
        createBlock('heading', { html: 'Something new is here' }),
        createBlock('text', { html: p('Tell readers what changed and why it matters to them, in two or three sentences.') }),
        createBlock('button', { text: 'See what’s new', href: 'https://example.com' }),
      ]]),
    ],
  },
  {
    id: 'newsletter',
    name: 'Newsletter',
    description: 'An intro, two stories side by side and a footer',
    rows: () => [
      createRow([1], [[createBlock('heading', { html: 'This month' }), createBlock('text', { html: p('A one-line intro to this issue.') })]]),
      createRow([1, 1], [
        [createBlock('heading', { html: 'First story', level: 2, fontSize: 20 }), createBlock('text', { html: p('A short summary of the story.') }), createBlock('button', { text: 'Read the first story', href: 'https://example.com', align: 'left' })],
        [createBlock('heading', { html: 'Second story', level: 2, fontSize: 20 }), createBlock('text', { html: p('A short summary of the story.') }), createBlock('button', { text: 'Read the second story', href: 'https://example.com', align: 'left' })],
      ]),
      createRow([1], [[createBlock('divider'), createBlock('text', { html: p('You get this email because you subscribed. <a href="{{unsubscribe_url}}">Unsubscribe from this list</a>.'), align: 'center' })]]),
    ],
  },
  {
    id: 'item-update',
    name: 'Item update',
    description: 'Tells someone about one item, with its details and a link',
    needsData: true,
    rows: ({ schema, tokenPrefix: x }) => {
      const fields = (schema?.fields ?? []).slice(0, 3);
      return [
        createRow([1], [[
          createBlock('heading', { html: `{{${x}.name}}` }),
          createBlock('text', { html: p(`Here’s the latest on {{${x}.name}}.`) }),
          ...fields.map((f) => createBlock('field', { path: f.id })),
          createBlock('button', { text: 'Open the item', href: `{{${x}.url}}` }),
        ]]),
      ];
    },
  },
];

export function StarterScreen({ onStart, onBlank }: { onStart: (rows: Row[]) => void; onBlank: () => void }) {
  const t = useT();
  const icon = useIcon();
  const config = useConfig();
  const { schema, readOnly, tokenPrefix } = useEditor();
  if (readOnly) return <div className="mb-empty">{t('This email is empty.')}</div>;
  const starters = (config.starters === false ? [] : config.starters ?? DEFAULT_STARTERS).filter((s) => !s.needsData || schema);
  if (!starters.length) return <div className="mb-empty">{t('Drag a block or a column layout here to start.')}</div>;
  return (
    <div className="mb-starter">
      <h2 className="mb-starter-title">{t('Start your email')}</h2>
      <p className="mb-muted">{t('Pick a layout to begin from, or drag a block or a column layout here.')}</p>
      <div className="mb-starter-grid">
        {starters.map((s) => (
          <button key={s.id} type="button" className="mb-starter-card" onClick={() => onStart(s.rows({ schema: schema ?? null, tokenPrefix }))}>
            <span className="mb-starter-icon">{s.icon ?? icon(s.needsData ? 'data' : 'blocks')}</span>
            <span className="mb-starter-name">{t(s.name)}</span>
            {s.description && <span className="mb-starter-desc">{t(s.description)}</span>}
          </button>
        ))}
        <button type="button" className="mb-starter-card is-blank" onClick={onBlank}>
          <span className="mb-starter-icon">{icon('text')}</span>
          <span className="mb-starter-name">{t('Start blank')}</span>
          <span className="mb-starter-desc">{t('One empty column to fill yourself')}</span>
        </button>
      </div>
    </div>
  );
}
