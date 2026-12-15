#!/usr/bin/env node
/**
 * mailblocks-mcp: run the MCP server over stdio.
 *   npx @mailblocks/mcp --dir ./email-library
 * The folder holds drafts, templates, components and themes as JSON files.
 * MAILBLOCKS_DIR works too. Default: ./mailblocks-data
 */
import { resolve } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createFileLibrary } from './fileStore';
import { createMailblocksServer } from './server';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  process.stdout.write('Usage: mailblocks-mcp [--dir <folder>]\nRuns the mailblocks MCP server over stdio. Data is kept as JSON files in the folder (default ./mailblocks-data, or MAILBLOCKS_DIR).\n');
  process.exit(0);
}
const i = args.indexOf('--dir');
const dir = resolve(i >= 0 && args[i + 1] ? args[i + 1] : process.env.MAILBLOCKS_DIR || 'mailblocks-data');

const server = createMailblocksServer(createFileLibrary(dir));
await server.connect(new StdioServerTransport());
process.stderr.write(`mailblocks MCP server ready (data: ${dir})\n`);
