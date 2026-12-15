#!/usr/bin/env node
/**
 * mailblocks-mcp: run the MCP server over stdio (default) or Streamable HTTP.
 *   npx @mailblocks/mcp --dir ./email-library
 *   npx @mailblocks/mcp --http --port 3000 --token $TOKEN
 */
import { resolve } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createFileLibrary } from './fileStore';
import { createHttpServer } from './http';
import { createMailblocksServer } from './server';

const HELP = `Usage: mailblocks-mcp [options]

Runs the mailblocks MCP server. Data is kept as JSON files in one folder.

Options:
  --dir <folder>          Data folder (MAILBLOCKS_DIR, default ./mailblocks-data)
  --http                  Serve Streamable HTTP instead of stdio
  --port <n>              HTTP port (PORT, default 3000)
  --host <addr>           Interface to listen on (MAILBLOCKS_HOST, default 127.0.0.1)
  --token <secret>        Bearer token clients must send (MAILBLOCKS_TOKEN).
                          Required when --host is not 127.0.0.1 / localhost.
  --allowed-host <name>   Public host name of the server, e.g. mail-mcp.example.com (repeatable)
  --allowed-origin <url>  Browser origin allowed to call the server (repeatable)
  -h, --help              Show this help
`;

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  process.stdout.write(HELP);
  process.exit(0);
}
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : undefined;
};
const many = (name: string) => args.flatMap((a, i) => (a === name && args[i + 1] ? [args[i + 1]] : []));
const list = (v: string | undefined) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);

const dir = resolve(opt('--dir') ?? process.env.MAILBLOCKS_DIR ?? 'mailblocks-data');
const store = createFileLibrary(dir);

if (args.includes('--http')) {
  const port = Number(opt('--port') ?? process.env.PORT ?? 3000);
  const host = opt('--host') ?? process.env.MAILBLOCKS_HOST ?? '127.0.0.1';
  const token = opt('--token') ?? process.env.MAILBLOCKS_TOKEN;
  try {
    const http = createHttpServer(store, {
      host,
      token,
      allowedHosts: [...many('--allowed-host'), ...list(process.env.MAILBLOCKS_ALLOWED_HOSTS)],
      allowedOrigins: [...many('--allowed-origin'), ...list(process.env.MAILBLOCKS_ALLOWED_ORIGINS)],
    });
    http.listen(port, host, () => process.stderr.write(`mailblocks MCP server on http://${host}:${port}/mcp (data: ${dir}${token ? ', token required' : ''})\n`));
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    process.exit(1);
  }
} else {
  const server = createMailblocksServer(store);
  await server.connect(new StdioServerTransport());
  process.stderr.write(`mailblocks MCP server ready (data: ${dir})\n`);
}
