import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { request, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createFileLibrary, createHttpServer } from '../src';

let dir: string;
let http: Server;
let base: string;
const TOKEN = 'test-token-123';

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mailblocks-http-'));
  http = createHttpServer(createFileLibrary(dir), { token: TOKEN });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await new Promise((r) => http.close(r));
  await rm(dir, { recursive: true, force: true });
});

async function connect(token = TOKEN) {
  const client = new Client({ name: 'http-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return client;
}
const text = (r: any) => JSON.parse(r.content[0].text);

describe('HTTP mode', () => {
  it('serves tools to several clients over one shared library', async () => {
    const a = await connect();
    const b = await connect();
    expect((await a.listTools()).tools.length).toBeGreaterThan(60);
    await a.callTool({ name: 'create_design', arguments: { draftId: 'shared' } });
    await a.callTool({ name: 'add_row', arguments: { draftId: 'shared', row: { blocks: [[{ type: 'heading', props: { html: 'Hi {{item.name}}' } }]] } } });
    const r = text(await b.callTool({ name: 'render_email', arguments: { draftId: 'shared', data: { item: { name: 'Team' } } } }));
    expect(r.html).toContain('Hi Team');
    await Promise.all([a.close(), b.close()]);
  });

  it('gives each concurrent save its own version', async () => {
    const a = await connect();
    await a.callTool({ name: 'create_design', arguments: { draftId: 'd' } });
    const clients = await Promise.all([connect(), connect(), connect(), connect()]);
    const saved = await Promise.all(clients.map((c, i) => c.callTool({ name: 'save_template', arguments: { draftId: 'd', templateId: 't', name: 'T', note: `n${i}` } })));
    expect(saved.map((s) => text(s).version).sort()).toEqual([1, 2, 3, 4]);
    await Promise.all([a, ...clients].map((c) => c.close()));
  });

  it('rejects missing tokens, foreign origins, bad hosts and other methods', async () => {
    const post = (headers: Record<string, string>) =>
      fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
    expect((await post({})).status).toBe(401);
    expect((await post({ authorization: 'Bearer wrong' })).status).toBe(401);
    expect((await post({ authorization: `Bearer ${TOKEN}`, origin: 'https://evil.example' })).status).toBe(403);
    expect((await fetch(`${base}/mcp`, { headers: { authorization: `Bearer ${TOKEN}` } })).status).toBe(405);
    expect((await fetch(`${base}/healthz`)).status).toBe(200);
    await expect(connect('nope')).rejects.toThrow();
  });

  it('refuses to listen on a public interface without a token, and checks Host without one', async () => {
    expect(() => createHttpServer(createFileLibrary(dir), { host: '0.0.0.0' })).toThrow(/token/);
    const open = createHttpServer(createFileLibrary(dir));
    await new Promise<void>((r) => open.listen(0, '127.0.0.1', r));
    const port = (open.address() as AddressInfo).port;
    // fetch can't set Host, so use node:http, as a DNS-rebinding page's request would arrive.
    const status = await new Promise<number>((ok, fail) => request({ host: '127.0.0.1', port, path: '/healthz', headers: { host: 'attacker.example' } }, (r) => { r.resume(); ok(r.statusCode!); }).on('error', fail).end());
    expect(status).toBe(403);
    expect((await fetch(`http://127.0.0.1:${port}/healthz`)).status).toBe(200);
    await new Promise((r) => open.close(r));
  });
});
