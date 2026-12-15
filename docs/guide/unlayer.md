# Import from Unlayer

```ts
import { importUnlayerDesign } from '@mailblocks/core/importers';
const { design, warnings, stats } = importUnlayerDesign(unlayerJson);
```

Rows, columns, text, headings, images, buttons, dividers, HTML, social, menus, video and tables are mapped. Anything else becomes an HTML block, and display conditions are reported in `warnings`.
