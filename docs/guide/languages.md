# Languages and data contracts

## Language versions

One email can hold several languages. Layout, style and data stay shared; each extra language keeps its own words, links and images, stored by the same content keys as `getContent` / `setContent` (`email.subject`, `<blockId>.html`, `<blockId>.href`...). The main language is `body.lang` (or `en`).

```ts
import { addLanguage, setTranslation, translationStatus, localizeDesign } from '@mailblock/core/api';
import { renderEmail } from '@mailblock/core/render/node';

let d = addLanguage(design, { language: 'de', name: 'Deutsch' }).design;
d = setTranslation(d, { language: 'de', content: { 'email.subject': 'Ihr Angebot für {{item.name}}', 'b_hero.html': '<p>Hallo</p>' } }).design;

translationStatus(d, 'de'); // { total, done, missing, outdated, fields: [{ key, where, source, text, state }] }
await renderEmail(d, { language: 'de' }); // or renderJson({ design: d, language: 'de', data })
```

- Every translation remembers the text it was made from. When the main text changes, the translation shows as **out of date** until it is updated or confirmed with `confirmTranslations`.
- Fields that aren't translated yet fall back to the main language.
- Arabic, Hebrew, Persian, Urdu and other right-to-left languages render right to left (`direction` on the language overrides it), and `lang` is set to the language. The layout mirrors: columns run right to left (Outlook for Windows included), text aligned left aligns right and the other way round, and padding swaps sides (`mirrorDesign` does this on its own). Latin names, dates and number ranges inside Arabic or Hebrew text stay in one piece and in order.
- Countdown labels left at Days, Hours, Minutes and Seconds show in each version's language (Tage, أيام, 日). Labels you wrote stay, and translators can set them per language.
- Each reader gets the version that fits their languages or locale; see [Which language version is sent](/guide/formats#which-language-version-is-sent).
- `exportTranslations(d, { language })` gives a JSON file for a translator or a translation service (`{ format: 'mailblock-translation', fields: [{ key, where, hint, maxLength, source, text, state }] }`); `importTranslations(d, { file })` reads it back and reports skipped keys and translations made from older text.
- `localizeDesign(d, 'de')` returns the design in one language, without translations, for any tool that expects a plain design.
- `checkDesign` warns about untranslated and outdated fields, and about a translation that dropped a merge tag (the German text lost `{{item.name}}`).

**In the editor**, the Languages button opens a panel with each language's progress. Add or remove a language, translate field by field (with a To do filter), export a file for a translator and import it back. "Show on canvas" (or the language menu in the top bar) shows the email in that language: type on the canvas as usual, and the words, links and images you change go to that language. Adding, moving or restyling content is off while a language is shown, because it would change every language. The preview (`EmailPreview`) has a language menu to check each version as readers get it, right to left included; pass `language` to open on one. Turn the button off with `toolbar={{ languages: false }}`; the handle has `openLanguages()`, `getLanguage()` and `setLanguage(code)`.

**MCP and registry operations:** `list_languages`, `add_language`, `remove_language`, `get_translation_status`, `set_translation`, `confirm_translations`. `render_email` takes `language`.

## Data contracts

A data contract is the data a template needs, worked out from its merge tags, data fields, repeaters, repeated rows and conditions:

```ts
import { dataContract, contractJsonSchema, validateData, setDataRequirements } from '@mailblock/core/data';

dataContract(design, { schema });
// { fields: [{ path: 'item.name', type: 'text', required: true, usedIn: [{ nodeId, where: 'Row 2 › text', as: 'text' }] },
//            { path: 'item.children[]', type: 'list', ... }, { path: 'item.children[].qty', type: 'number', list: 'item.children[]', ... }] }

contractJsonSchema(dataContract(design, { schema })); // JSON Schema for the { item, globals } data renderJson takes
validateData(design, data, { schema });                // { ok, issues: [{ path, level: 'error' | 'warning', message }] }
```

- Values used in text, links, images and data fields are required; values only used in conditions, and lists only used to repeat rows, are optional.
- Authors add notes with `setDataRequirements(design, { fields: { 'item.url': { required: false, description: 'Order page', example: 'https://…' } } })`, stored in `design.contract` and kept with the template.
- `validateData` reports missing or empty required values (errors) and values of the wrong kind, such as text where a number or date is expected (warnings). Lists are checked item by item.
- `renderJson` checks data by default when data is given and returns `dataIssues`. Pass `checkData: 'strict'` to fail the render (`ok: false`) when a required value is missing, or `'off'` to skip the check.

**In the editor**, the Data button opens "Data this email needs": every value grouped by record, lists and shared values, with its type and where it is used. Tick Required, add a description and an example, copy or download the JSON Schema, and check the sample data or any pasted JSON.

**MCP and registry operations:** `get_data_contract`, `get_data_json_schema`, `set_data_requirements`, `validate_data`.

## Merge tag typo checks

The Check panel and `checkDesign` catch merge tag mistakes before they reach an inbox:

- a tag that is never closed (`{{item.name`), a missing brace (`{item.name}}`), an empty tag, or spaces and odd characters inside it;
- the wrong case (`{{Item.status}}`), with a one-click fix;
- a field that doesn't exist, with "Did you mean `{{item.status}}`?" and a one-click fix, matching the data schema's fields, child fields, shared values and your `knownTags`;
- a bare field name without the item prefix (`{{status}}`) when a schema is given.
