/**
 * Streamable HTTP mode: one hosted server and one library for a whole team.
 * Stateless: each POST /mcp gets its own MCP server over the shared store,
 * so it runs behind a load balancer without sticky sessions.
 */
import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { FileLibrary } from './fileStore';
import { createMailblocksServer, createWriteLock, SERVER_VERSION } from './server';

export interface HttpServerOptions {
  /** Clients must send "Authorization: Bearer <token>". Required unless the host is loopback. */
  token?: string;
  /** Interface to listen on. Default 127.0.0.1. */
  host?: string;
  /** Host header values to accept besides localhost (e.g. "mail-mcp.example.com"). When set, other hosts are refused. */
  allowedHosts?: string[];
  /** Browser origins allowed to call the server (CORS). Default: none. */
  allowedOrigins?: string[];
  /** Path of the MCP endpoint. Default /mcp. */
  path?: string;
  /** Largest request body in bytes. Default 4 MB. */
  maxBodyBytes?: number;
}

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

export function isLoopback(host: string): boolean {
  return LOOPBACK.has(host);
}

function sameToken(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

function rpcError(res: ServerResponse, status: number, message: string, headers: Record<string, string> = {}) {
  sendJson(res, status, { jsonrpc: '2.0', error: { code: -32000, message }, id: null }, headers);
}

async function readBody(req: IncomingMessage, limit: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw Object.assign(new Error('Request body too large'), { status: 413 });
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Body is not valid JSON'), { status: 400 });
  }
}

/** A Node HTTP server for the MCP endpoint. Call .listen(port, host) on it. */
export function createHttpServer(store: FileLibrary, options: HttpServerOptions = {}): HttpServer {
  const host = options.host ?? '127.0.0.1';
  if (!options.token && !isLoopback(host)) {
    throw new Error(`Refusing to listen on ${host} without a token. Set --token or MAILBLOCKS_TOKEN, or listen on 127.0.0.1.`);
  }
  const path = options.path ?? '/mcp';
  const limit = options.maxBodyBytes ?? 4 * 1024 * 1024;
  const lock = createWriteLock();
  const extraHosts = new Set((options.allowedHosts ?? []).map((h) => h.toLowerCase()));
  const origins = new Set(options.allowedOrigins ?? []);

  const hostAllowed = (header: string | undefined) => {
    if (!header) return false;
    const name = header.toLowerCase().replace(/:\d+$/, '').replace(/^\[(.*)\]$/, '$1');
    return isLoopback(name) || extraHosts.has(name) || extraHosts.has(header.toLowerCase());
  };
  // Without a token the server must be on loopback, and only localhost Host headers are accepted
  // (stops DNS rebinding). With a token the check runs only when allowedHosts is given.
  const checkHost = !options.token || extraHosts.size > 0;

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const origin = req.headers.origin;
    const cors: Record<string, string> = {};
    if (origin) {
      if (!origins.has(origin)) return rpcError(res, 403, `Origin ${origin} is not allowed.`);
      Object.assign(cors, {
        'access-control-allow-origin': origin,
        'access-control-allow-headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id',
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-expose-headers': 'mcp-session-id',
        vary: 'origin',
      });
    }
    // Protects a server on localhost from DNS rebinding.
    if (checkHost && !hostAllowed(req.headers.host)) return rpcError(res, 403, 'Host not allowed.', cors);

    if (url.pathname === '/healthz' && req.method === 'GET') return sendJson(res, 200, { ok: true, version: SERVER_VERSION }, cors);
    if (url.pathname !== path) return sendJson(res, 404, { error: 'Not found' }, cors);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      return res.end();
    }
    if (options.token) {
      const auth = req.headers.authorization ?? '';
      const given = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      if (!sameToken(given, options.token)) return rpcError(res, 401, 'Missing or wrong bearer token.', { ...cors, 'www-authenticate': 'Bearer' });
    }
    if (req.method !== 'POST') return rpcError(res, 405, 'Method not allowed. This server is stateless: send JSON-RPC with POST.', { ...cors, allow: 'POST, OPTIONS' });

    let body: unknown;
    try {
      body = await readBody(req, limit);
    } catch (e) {
      return rpcError(res, (e as { status?: number }).status ?? 400, (e as Error).message, cors);
    }

    for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
    const server = createMailblocksServer(store, { lock });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      if (!res.headersSent) rpcError(res, 500, e instanceof Error ? e.message : 'Internal error');
    }
  });
}
