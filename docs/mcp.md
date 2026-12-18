# MCP server

An [MCP](https://modelcontextprotocol.io) server for [mailblocks](https://github.com/DharmikJagodana/mailblock). It lets Claude, Cursor, VS Code and any other MCP client design, theme, write, check and render HTML emails.

The server is stateless and stores nothing. `create_design` returns a design JSON, and every design tool takes the design and returns the changed one. Saving designs, templates, versions, components and themes is up to your app or the assistant.

## Set up

Claude Code:

```bash
claude mcp add mailblocks -- npx -y @mailblock/mcp
```

Claude Desktop, Cursor, VS Code and others (`mcpServers` in the client's config file):

```json
{
  "mcpServers": {
    "mailblocks": {
      "command": "npx",
      "args": ["-y", "@mailblock/mcp"]
    }
  }
}
```

Then ask, for example: *"Design an order confirmation email for Acme with a purple brand theme, then render it with this order JSON."*

## Tools

**Design (57 tools).** Every operation of the mailblocks API is a tool. Each takes the design JSON and returns the changed design with its outline, so the assistant always knows the row, column and block ids and passes the latest design to the next call.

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

**Batches and imports.** `apply_operations` runs many steps on a design at once, all or nothing. In a step, `"$1"` stands for the id made by step 1. `import_design` checks a design JSON (from the editor, for example) and brings it to the current schema version.

**Render and check.**
- `render_email` renders a design with plain JSON data. Pass theme JSON as `theme` to style it, and `recipient: { locale, timezone }` to render for one reader (their language version and formats). It returns the subject, preheader, HTML, plain text, size and an email client report.
- `check_email` checks accessibility and quality (alt text, contrast, links, heading order, merge tags, size). It also reports what Outlook, Gmail, Apple Mail, Yahoo and Samsung Email would drop or change.
- `get_base_theme` shows every token, surface and variant a theme can set.

## Prompts

- `design_email` (goal, audience) walks the assistant through a new email. It applies the theme, writes the copy, checks the email, renders it and hands back the design JSON.
- `make_theme` (brand, colors, mood) builds a brand theme with only the tokens that differ, checks contrast, previews it on a design and hands back the theme JSON.

## Resource

`mailblocks://guide` explains the design format, theme variants and surfaces, content keys, merge tags and good email practice for the assistant.

## Use it in your own app

```ts
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMailblocksServer } from '@mailblock/mcp';

const server = createMailblocksServer();
await server.connect(new StdioServerTransport());
```

Because the server keeps no state, you can connect it to any MCP transport, including your own HTTP endpoint behind your own authentication.

## License

MIT
