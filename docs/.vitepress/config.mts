import { defineConfig } from 'vitepress';

export default defineConfig({
  title: 'mailblocks',
  description: 'Open-source email builder: editor, JSON-to-HTML renderer, themes, versioned components and an MCP server.',
  base: process.env.DOCS_BASE ?? '/mailblock/',
  cleanUrls: true,
  lastUpdated: true,
  markdown: {
    // Merge tags such as {{item.name}} appear in inline code; keep Vue from reading them.
    config(md) {
      const inline = md.renderer.rules.code_inline!;
      md.renderer.rules.code_inline = (...args) => inline(...args).replace('<code', '<code v-pre');
    },
  },
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'MCP server', link: '/mcp' },
      { text: 'npm', link: 'https://www.npmjs.com/package/@mailblock/core' },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Getting started', link: '/guide/getting-started' },
          { text: 'The editor', link: '/guide/editor' },
          { text: 'Configuring the editor', link: '/guide/config' },
          { text: 'Styling the editor', link: '/guide/design-system' },
          { text: 'Functional API', link: '/guide/api' },
          { text: 'Rendering', link: '/guide/rendering' },
          { text: 'Data', link: '/guide/data' },
          { text: 'Dates, numbers and locales', link: '/guide/formats' },
          { text: 'Languages and data contracts', link: '/guide/languages' },
          { text: 'Themes', link: '/guide/themes' },
          { text: 'Components and versions', link: '/guide/components' },
          { text: 'Import from Unlayer', link: '/guide/unlayer' },
        ],
      },
      { text: 'AI', items: [{ text: 'MCP server', link: '/mcp' }] },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/DharmikJagodana/mailblock' }],
    search: { provider: 'local' },
    editLink: { pattern: 'https://github.com/DharmikJagodana/mailblock/edit/main/docs/:path' },
    footer: { message: 'MIT licensed' },
  },
});
