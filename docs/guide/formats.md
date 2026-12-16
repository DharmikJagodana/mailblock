# Dates, numbers and each reader's locale

Dates and numbers are written for the person who reads the email: their language, their region's order and separators, their calendar, digits and time zone. Everything comes from the runtime's `Intl`, so every locale it knows works, not a fixed list.

| Reader | `{{item.close_date \| date: "long"}}` | `{{item.amount \| currency: "EUR"}}` |
| --- | --- | --- |
| en-US | December 15, 2026 | €12,500.50 |
| en-GB | 15 December 2026 | €12,500.50 |
| de-DE | 15. Dezember 2026 | 12.500,50 € |
| fr-FR | 15 décembre 2026 | 12 500,50 € |
| ar-AE | 15 ديسمبر 2026 | 12,500.50 € |
| ar-EG | ١٥ ديسمبر ٢٠٢٦ | ‏١٢٬٥٠٠٫٥٠ € |
| ja-JP | 2026年12月15日 | €12,500.50 |
| hi-IN | 15 दिसंबर 2026 | €12,500.50 |

## Formats in merge tags

Add a format after a `|`, the same way Liquid does. A tag can have several.

```text
{{item.close_date | date: "long"}}                 15 December 2026
{{item.close_date | date: "dd/MM/yyyy"}}           15/12/2026
{{item.meeting | date: "long-time", "Asia/Dubai"}} 15 December 2026 at 13:30
{{item.close_date | date: "relative"}}             in 3 days
{{item.amount | currency: "EUR"}}                  €12,500.50
{{item.amount | currency}}                         uses the reader's or the email's currency
{{item.amount | number: 0}}                        12,501
{{item.progress | percent}}                        60%   (60 means 60%)
{{item.views | compact}}                           12.5K
{{item.distance | unit: "kilometer"}}              42 km
{{item.balance | accounting: "USD"}}               ($50.00)
{{item.first_name | default: "there"}}             there, when the value is empty
{{item.name | upper}}   | lower   | capitalize
```

In the editor you don't type these. Click a tag chip to pick how it shows, with a live preview in the email's locale; date and number tags offer their formats as soon as you insert them. Tags with a `default` count as optional in the [data contract](/guide/languages).

### Date formats

A named style follows the locale's own layout:

| Style | en-US | de-DE |
| --- | --- | --- |
| `short` | 12/15/26 | 15.12.26 |
| `medium` | Dec 15, 2026 | 15.12.2026 |
| `long` | December 15, 2026 | 15. Dezember 2026 |
| `full` | Tuesday, December 15, 2026 | Dienstag, 15. Dezember 2026 |
| `relative` | in 3 days, yesterday | in 3 Tagen, gestern |
| `time` | 9:30 AM | 09:30 |
| `medium-time`, `long-time`, `full-time` | date and time | |
| `month-year`, `day-month`, `weekday`, `year` | December 2026, ... | |
| `iso` | 2026-12-15 | 2026-12-15 |

Or write a pattern. Names and digits still come from the locale.

| Token | Meaning | Token | Meaning |
| --- | --- | --- | --- |
| `yyyy` `yy` | year | `EEEE` `EEE` | weekday, long or short |
| `MMMM` `MMM` | month name, long or short | `HH` `H` | hour 0-23 |
| `MM` `M` | month number | `hh` `h` `a` | hour 1-12 and AM/PM |
| `dd` `d` | day | `mm` `ss` | minutes, seconds |
| `Do` | 15th (English) | `Q` `z` | quarter, time zone name |
| `'text'` | written as is | | |

Plain dates (no time) are calendar dates and never move with a time zone. Values with a time are shown in the reader's time zone, else the email's, else UTC; a `date` format can name its own zone as a second argument.

## The email's own settings

**Email settings → Dates and numbers** sets the defaults for the whole email, stored in `body.formats`:

```json
{
  "locale": "en-GB",
  "timezone": "Europe/London",
  "dateFormat": "long",
  "currency": "GBP",
  "calendar": "gregory",
  "numbering": "latn"
}
```

Without a locale, the content language (`body.lang`) is used. A language version (say German) uses the format locale only when it is for that language, so an `en-GB` setting doesn't carry into the German email; it is written in `de` instead.

The **Field** block and repeater columns have the same pickers: number style (number, currency, percent, compact, accounting), decimals, currency, date format and time zone.

## Each reader's locale

Send the reader's locale with the data or the render call. Their settings win over the data's own and the email's.

```ts
const out = await renderJson({
  template: { id: 'quote' },
  data: { item: deal },
  recipient: { locale: 'de-AT', timezone: 'Europe/Vienna', currency: 'EUR' },
});
out.language; // "de"     the German version, picked from the locale
out.locale;   // "de-AT"  what dates and numbers used
```

`recipient` can also travel inside the data (`data.recipient`), which suits a queue that stores one JSON per email:

```json
{
  "item": { "name": "Acme renewal", "close_date": "2026-12-31", "amount": 12500 },
  "recipient": { "locale": "ar-AE", "timezone": "Asia/Dubai", "calendar": "islamic-umalqura" }
}
```

| Recipient field | What it does |
| --- | --- |
| `locale` | BCP 47 tag such as `de-AT`, `pt-BR`, `ar-AE`, `ja-JP`. Formats dates and numbers, and picks the language version. |
| `timezone` | IANA name such as `America/New_York`. Shifts values that have a time. |
| `calendar` | `gregory`, `islamic-umalqura`, `islamic-civil`, `persian`, `hebrew`, `buddhist`, `japanese`, `chinese`, `indian`, ... |
| `numbering` | Digits: `latn`, `arab`, `arabext`, `deva`, `beng`, `thai`, `tamldec`, `hanidec`, ... |
| `currency` | Used by currency formats that don't name one. |
| `dateFormat` | The reader's preferred date format, a style or a pattern. |
| `language` | Send this language version. Default: picked from `languages`, then `locale`. |
| `languages` | The languages the reader reads, best first: a list (`['fr-CA', 'fr', 'en']`, e.g. the browser's `navigator.languages`) or an `Accept-Language` header (`'fr-CA,fr;q=0.9,en;q=0.8'`). Without a `locale`, the first one in the language sent also formats dates and numbers. |

### Which language version is sent

Unless `language` is given, the reader's `languages` are tried in order, then their `locale`. The first language the email has in any form wins (a `ca-ES, es, en` reader of an email with Spanish gets Spanish). Within that language the closest version is picked:

1. the exact tag (`pt-BR`)
2. the same region (`de-AT` reader, `de-AT` version)
3. the same regional variety: `pt-AO` and `pt-MZ` read `pt-PT`, `es-MX` and `es-US` read `es-419`, `en-AU` and `en-IN` read `en-GB`
4. the plain language (`pt`), then any other region of it

Scripts must match: a `zh-TW` or `zh-HK` reader gets `zh-Hant`, never `zh-Hans`, and `sr-Cyrl` never gets `sr-Latn`. Old and alternative codes are understood (`iw` is Hebrew, `in` Indonesian, `no` Norwegian Bokmål). When nothing fits, the main language is sent. See [Languages](/guide/languages) for adding versions.

To send a batch, `groupByLanguage(design, readers)` groups readers by the version each gets, so each version is rendered once per group (render per reader when their dates and numbers differ too):

```ts
import { groupByLanguage } from '@mailblock/core';

for (const { language, readers } of groupByLanguage(design, customers)) {
  // customers: [{ email, recipient: { locale: 'de-AT' } }, { email, recipient: { languages: req.headers['accept-language'] } }, ...]
}
```

### What wins

For each setting, the first one present is used:

1. `recipient` (render option, then `data.recipient`)
2. the data's own `locale`, `timezone`, `calendar`, `numbering`, `currency`, `dateFormat`
3. the email's `body.formats`
4. the content language, then `en-US` and UTC

## Template output

With `output.templateLanguage: "liquid"`, formats become Liquid filters where Liquid has one: `date` (as a strftime string such as `"%d %b %Y"`), `number` (`round`), `default`, `upcase`, `downcase` and `capitalize`. The rest are left out with a warning, because Liquid formats in the platform's locale. Handlebars output leaves formats out and says so.

## Checks

The Check panel warns about a format it doesn't know (`| dat: "long"`), a time zone or currency code that doesn't exist, a unit it can't show, and a date format on a field that isn't a date (when the data's field types are known).

## Functions

```ts
import { formatDateIn, formatNumberIn, localeTag, languageFor, readLanguages, groupByLanguage, parseFilters, buildTag } from '@mailblock/core';

formatDateIn(new Date(), 'long', { locale: 'fr-FR', timezone: 'Europe/Paris' });
formatNumberIn(0.5, { style: 'currency', currency: 'JPY' }, 'ja-JP');
localeTag('ar-SA', { calendar: 'islamic-umalqura', numbering: 'latn' }); // "ar-SA-u-ca-islamic-umalqura-nu-latn"
buildTag('item.due', [{ name: 'date', args: ['long'] }]); // '{{item.due | date: "long"}}'
languageFor(design, 'fr-CA,fr;q=0.9,en;q=0.8'); // "fr", or null for the main language
readLanguages('en;q=0.5, de'); // ["de", "en"]
```
