# Without React (script tag)

`mount(element, options)` puts the editor on any page: plain HTML, a CMS, jQuery, Vue, Svelte, Angular, or a server-rendered app. It takes the same options as the React component's props, and returns the same methods as its ref, plus `update` and `destroy`.

## With a script tag

The `dist/browser` folder of `@mailblock/core` is a ready-made build with React inside. Serve it yourself or from a CDN:

```html
<div id="editor" style="height: 100vh"></div>

<script src="https://unpkg.com/@mailblock/core/dist/browser/mailblock.global.js"></script>
<script>
  Mailblock.mount('#editor', {
    defaultValue: savedDesign,              // or leave it out for a new email
    onSave: (design) => fetch('/api/emails/42', { method: 'POST', body: JSON.stringify(design) }),
    onDirtyChange: (dirty) => { saveButton.disabled = !dirty; },
  }).then((editor) => {
    saveButton.onclick = () => editor.save();
  });
</script>
```

`mailblock.global.js` is tiny. It adds `mailblock.css` to the page (add `data-no-css` to the script tag to do that yourself), then loads `mailblock.js` from the same folder. That is why `Mailblock.mount` returns a promise.

On a page that can use modules, import it directly. `mount` then returns the editor at once:

```html
<link rel="stylesheet" href="https://unpkg.com/@mailblock/core/dist/browser/mailblock.css">
<script type="module">
  import { mount, httpCatalog } from 'https://unpkg.com/@mailblock/core/dist/browser/mailblock.js';

  const catalog = httpCatalog({ baseUrl: '/api' });
  const editor = mount('#editor', {
    defaultValue: savedDesign,
    components: catalog.components,
    themes: catalog.themes,
    versions: catalog.versions('welcome'),
    onSave: (design) => saveTemplate(design),
  });
</script>
```

`mailblock.js` also exports `httpCatalog`, `cachedComponents`, `cachedThemes`, `renderEmail`, `importJson` and `exportJson`. [examples/script-tag](https://github.com/DharmikJagodana/mailblock/tree/main/examples/script-tag) is a complete page that keeps one design in localStorage.

## What loads when

| File | When |
| --- | --- |
| `mailblock.js` and one shared chunk, about 825 KB (React included) | when the page mounts the editor |
| the renderer, about 7 KB, then `mjml-browser`, about 1.5 MB | the first time something renders: preview, checks, history compare, `exportHtml` |
| a UI translation, 55 to 125 KB | only when the editor's `locale` is one of them |

## With a bundler

When the page already has React, or you bundle your own code, import `mount` from `@mailblock/core/embed`. It uses your copy of React (18 or 19) instead of bundling one:

```ts
import { mount } from '@mailblock/core/embed';
import '@mailblock/core/editor/styles.css';

const editor = mount(document.querySelector('#editor')!, { onSave });
```

This is also the way to wrap the editor for Vue, Svelte or Angular: mount it in the component's element when it's created, pass changed props to `update`, and call `destroy` when it's removed.

## The editor object

Every method of the React ref is there: `getDesign`, `setDesign`, `restore`, `save`, `isDirty`, `exportHtml`, `exportJson`, `undo`, `redo`, `openVersions` and the rest (see [The editor](./editor)). Two more:

- `update(options)` changes some options and keeps the others. A new `defaultValue` loads only when `designKey` changes too, the same as in React.
- `destroy()` removes the editor. Calling a method afterwards throws.

`mount` throws if a selector finds no element. Give the element a height: the editor fills it.
