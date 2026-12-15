# MCP server

An [MCP](https://modelcontextprotocol.io) server for [mailblocks](https://github.com/DharmikJagodana/mailblock). It lets Claude, Cursor, VS Code and any other MCP client design, theme, write, check and render HTML emails. Templates, components and themes are versioned and tagged.

It keeps everything as JSON files in one folder, so it needs no database:

```
mailblocks-data/
  drafts/       emails being worked on
  templates/    saved templates, every version
  components/   shared rows (headers, footers, cards), every version
  themes/       brand themes, every version
```

## Set up

Claude Code:

```bash
claude mcp add mailblocks -- npx -y @mailblock/mcp --dir ./mailblocks-data
```

Claude Desktop, Cursor, VS Code and others (`mcpServers` in the client's config file):

```json
{
  "mcpServers": {
    "mailblocks": {
      "command": "npx",
      "args": ["-y", "@mailblock/mcp", "--dir", "/absolute/path/to/mailblocks-data"]
    }
  }
}
```

The folder can also come from `MAILBLOCKS_DIR`. Without either, it is `./mailblocks-data`.

Then ask, for example: *"Design an order confirmation email for Acme, with our header component and the stable Acme theme, then render it with this order JSON."*

## Share one server with your team (HTTP)

Run the server once over Streamable HTTP. Then everyone's assistant uses the same templates, components and themes:

```bash
MAILBLOCKS_TOKEN=$(openssl rand -hex 32) \
  npx @mailblock/mcp --http --host 0.0.0.0 --port 3000 --dir /data/mailblocks
```

Clients connect to `https://<your-host>/mcp` with the header `Authorization: Bearer <token>`.

Claude Code:

```bash
claude mcp add --transport http mailblocks https://mail-mcp.example.com/mcp --header "Authorization: Bearer $MAILBLOCKS_TOKEN"
```

Clients that take a URL (`mcpServers` config):

```json
{
  "mcpServers": {
    "mailblocks": {
      "type": "http",
      "url": "https://mail-mcp.example.com/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

| Option | Env | Default | What it does |
| --- | --- | --- | --- |
| `--http` | | off | Serve HTTP instead of stdio. |
| `--port` | `PORT` | 3000 | Port. |
| `--host` | `MAILBLOCKS_HOST` | 127.0.0.1 | Interface to listen on. |
| `--token` | `MAILBLOCKS_TOKEN` | none | Bearer token. It is required on any host other than localhost. |
| `--allowed-host` | `MAILBLOCKS_ALLOWED_HOSTS` | none | Public host names to accept, comma-separated. Other `Host` headers are refused. |
| `--allowed-origin` | `MAILBLOCKS_ALLOWED_ORIGINS` | none | Browser origins allowed by CORS. Without one, browser requests are refused. |

How it works:

- **Stateless.** Each request is handled on its own, so the server needs no sticky sessions. `GET /healthz` is there for load balancers.
- **One change at a time.** Changes from all clients are applied in order, so two people saving the same template get version 3 and version 4, never two version 3s.
- **Run one instance per data folder.** That ordering only holds within one process. To run several instances, give them a database-backed store (see *Use your own store*).
- **Put it behind HTTPS.** For example, use a reverse proxy or your platform's load balancer, because the token must not travel in plain text.
- **Local use without a token.** Without a token, the server only listens on 127.0.0.1 and only accepts `localhost` Host headers. This protects it from DNS rebinding.

## Tools

**Design (57 tools).** Every operation of the mailblocks API is a tool that works on a draft and saves it. Each change returns the new outline, so the assistant always knows the row, column and block ids.

| Area | Tools |
| --- | --- |
| Design and body | `create_design`, `get_outline`, `update_body`, `list_block_types`, `describe_block` |
| Rows | `get_row`, `add_row`, `remove_row`, `replace_row`, `update_row`, `move_row`, `duplicate_row` |
| Columns | `get_column`, `add_column`, `remove_column`, `update_column`, `replace_column`, `set_column_widths`, `move_column` |
| Blocks | `get_block`, `list_blocks`, `add_block`, `remove_block`, `replace_block`, `update_block`, `move_block`, `duplicate_block` |
| Repeating groups | `create_group`, `update_group`, `ungroup`, `remove_group`, `set_row_group` |
| Linked components | `insert_component`, `set_component_version`, `set_component_version_everywhere`, `set_component_overrides`, `list_component_refs`, `component_from_rows` |
| Theme | `set_theme`, `set_theme_overrides`, `set_variant`, `set_surface`, `reset_style`, `validate_theme` |
| Content | `get_content_fields`, `get_content_schema`, `set_content` |
| Languages | `list_languages`, `add_language`, `remove_language`, `get_translation_status`, `set_translation`, `confirm_translations` |
| Data contract | `get_data_contract`, `get_data_json_schema`, `set_data_requirements`, `validate_data` |

**Drafts.** `list_drafts`, `get_design`, `import_design`, and `apply_operations`, which runs many steps at once, all or nothing. In a step, `"$1"` stands for the id made by step 1.

**Render and check.**
- `render_email` renders a draft or a stored template with plain JSON data. Pass `recipient: { locale, timezone }` to render for one reader (their language version and formats). It returns the subject, preheader, HTML, plain text, size, the versions used and an email client report.
- `check_email` checks accessibility and quality (alt text, contrast, links, heading order, merge tags, size). It also reports what Outlook, Gmail, Apple Mail, Yahoo and Samsung Email would drop or change.

**Versions and tags.**

| | List and read | Save | Tag | Usage |
| --- | --- | --- | --- | --- |
| Templates | `list_templates`, `list_template_versions`, `open_template` | `save_template` | `tag_template` | |
| Components | `list_components`, `get_component` | `save_rows_as_component` | `tag_component` | `find_component_usages` |
| Themes | `list_themes`, `get_theme` | `publish_theme` | `tag_theme` | `find_theme_usages` |

A version can be `"latest"`, a number, `"v3"` or a tag such as `"stable"`. A template that follows a tag changes when the tag moves.

## Prompts

- `design_email` (goal, audience, themeId, draftId) walks the assistant through a new email. It reuses existing components, applies the theme, writes the copy, checks the email and renders it.
- `make_theme` (brand, colors, mood, extends, draftId) builds a brand theme with only the tokens that differ, checks contrast, publishes it and previews it on a draft.

## Resource

`mailblocks://guide` explains the design format, theme variants and surfaces, content keys, merge tags and good email practice for the assistant.

## Use your own store

The server works with any store that implements the mailblocks store interfaces, such as a database or an API:

```ts
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMailblocksServer, createFileLibrary } from '@mailblock/mcp';

const server = createMailblocksServer(createFileLibrary('./mailblocks-data'));
await server.connect(new StdioServerTransport());

// or over HTTP
import { createHttpServer } from '@mailblock/mcp';
createHttpServer(myStore, { token: process.env.MAILBLOCKS_TOKEN, host: '0.0.0.0' }).listen(3000, '0.0.0.0');
```

`createMailblocksServer` takes a `FileLibrary`-shaped object: `ComponentStore`, `TemplateStore` and `ThemeStore` from `@mailblock/core/library`, plus `DraftStore` (`getDraft`, `saveDraft`, `listDrafts`).

## License

MIT
