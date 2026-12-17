# Data

The renderer reads one item:

```ts
import type { RenderData } from '@mailblock/core';

const data: RenderData = {
  item: {
    id: '555',
    name: 'Acme renewal',
    url: 'https://crm.example.com/deals/555',
    fields: {
      status: { id: 'status', type: 'status', text: 'Proposal sent', label: 'Proposal sent', color: '#fdab3d' },
      value: { id: 'value', type: 'number', text: '12500', number: 12500 },
      owner: { id: 'owner', type: 'people', text: 'Dana Lee', people: [{ id: '7', name: 'Dana Lee', email: 'dana@example.com' }] },
    },
    children: [/* line items, subtasks: same shape */],
    related: { contacts: [/* linked records: same shape */] },
  },
  globals: { company: { name: 'Acme Inc', website: 'https://acme.example' } },
  locale: 'en-US',
  timezone: 'Europe/London',
};
```

`locale` and `timezone` format the dates and numbers; a `recipient` object (`{ locale, timezone, calendar, numbering, currency, dateFormat, language }`) does the same for one reader and also picks their language version. See [Dates, numbers and locales](./formats).

Field types: `text`, `long_text`, `rich_text`, `number`, `status`, `date`, `datetime`, `date_range`, `time`, `boolean`, `rating`, `progress`, `breakdown`, `email`, `phone`, `link`, `location`, `country`, `color`, `id`, `audit`, `duration`, `people`, `tags`, `files`, `relation`, `lookup`. Each type has a default display (coloured label, chips, stars, progress bar, formatted number or date), which a block can override.

Content repeats per item in one way, with the same settings everywhere (source, filter, sort, limit and the `and {{count}} more` line):

- **A row.** Select it and open **Repeat for each…**. Pick **This row** to draw it once per item (a card per product), or **With other rows** to repeat it together with the rows next to it (a title row, a details row and a price row per product). Switching between the two keeps the settings. In the design, these are `row.repeat` and a group's `repeat`.
- **A repeating table or list block.** One table line or list item per item, inside a single block.

Every repeat loops over one source:

| Source | Items |
| --- | --- |
| `{ kind: 'children' }` | `item.children` |
| `{ kind: 'related', field }` | `item.related[field]`, or the field's lookup values when the records aren't loaded |
| `{ kind: 'list', field }` | one entry per person, file, tag or lookup value in a field |
| `{ kind: 'updates' }` | `item.updates` |

Inside a repeat, `{{item.x}}` reads the current entry, `{{parent.x}}` reads the email's own item and `{{index}}` is the row number.

Older templates can keep their own tag prefix with `itemPrefixes: ['item', 'record']`.
