#!/usr/bin/env node
/**
 * mailblocks-mcp: run the MCP server over stdio.
 *   npx @mailblock/mcp
 * The server is stateless: it stores nothing, so it needs no data folder.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMailblocksServer } from './server';

const HELP = `Usage: mailblocks-mcp

Runs the mailblocks MCP server over stdio. It stores nothing: every design
tool takes the design JSON and returns the changed design.

Options:
  -h, --help   Show this help
`;

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  process.stdout.write(HELP);
  process.exit(0);
}
const server = createMailblocksServer();
await server.connect(new StdioServerTransport());
process.stderr.write('mailblocks MCP server ready\n');
