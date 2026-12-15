import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { OPERATIONS } from '@mailblocks/core/api';
import { createFileLibrary, createMailblocksServer } from '../src';

let dir: string;
let client: Client;

async function call(name: string, args: Record<string, unknown> = {}) {
  const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[]; structuredContent?: any };
  if (r.isError) throw new Error(r.content[0].text);
  return r.structuredContent ?? JSON.parse(r.content[0].text);
}
async function callError(name: string, args: Record<string, unknown> = {}) {
  const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  expect(r.isError).toBe(true);
  return r.content[0].text;
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mailblocks-mcp-'));
  const server = createMailblocksServer(createFileLibrary(dir));
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
});
afterEach(async () => {
  await client.close();
  await rm(dir, { recursive: true, force: true });
});

describe('mailblocks MCP server', () => {
  it('lists every registry operation plus store, render and check tools', async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    for (const op of OPERATIONS) expect(names).toContain(op.name);
    for (const n of ['render_email', 'check_email', 'list_drafts', 'apply_operations', 'save_template', 'publish_theme', 'tag_component', 'find_theme_usages']) expect(names).toContain(n);
    expect(new Set(names).size).toBe(names.length);
    for (const t of tools) expect(t.inputSchema.type).toBe('object');
    expect(tools.find((t) => t.name === 'add_row')!.inputSchema.required).toContain('draftId');
  });

  it('designs, writes, checks, renders and versions an email through files', async () => {
    const created = await call('create_design', { draftId: 'welcome', name: 'Welcome' });
    expect(created.draftId).toBe('welcome');

    const batch = await call('apply_operations', {
      draftId: 'welcome',
      steps: [
        { op: 'add_row', input: { row: { columns: [1], variant: 'hero', blocks: [[{ type: 'heading', props: { html: 'Hi' } }, { type: 'button' }]] } } },
        { op: 'add_row', input: { row: { columns: [1, 1] } } },
      ],
    });
    expect(batch.ids).toHaveLength(2);

    const fields = await call('get_content_fields', { draftId: 'welcome' });
    const keys = JSON.stringify(fields);
    expect(keys).toContain('email.subject');

    const outline = await call('get_outline', { draftId: 'welcome' });
    


    await call('set_content', { draftId: 'welcome', content: { 'email.subject': 'Welcome aboard, {{item.name}}', 'email.preheader': 'Your account is ready' } });

    const rendered = await call('render_email', { draftId: 'welcome', data: { item: { name: 'Sam' } } });
    expect(rendered.ok).toBe(true);
    expect(rendered.subject).toBe('Welcome aboard, Sam');
    expect(rendered.html).toContain('<!doctype html>');
    expect(Array.isArray(rendered.clientIssues)).toBe(true);

    const slim = await call('render_email', { draftId: 'welcome', includeHtml: false });
    expect(slim.html).toBeUndefined();

    const checked = await call('check_email', { draftId: 'welcome' });
    expect(checked.quality).toBeTruthy();
    expect(checked.clients.byClient).toBeTruthy();

    expect((await call('save_template', { draftId: 'welcome', templateId: 'welcome', name: 'Welcome', note: 'first' })).version).toBe(1);
    expect((await call('save_template', { draftId: 'welcome', templateId: 'welcome', note: 'second' })).version).toBe(2);
    await call('tag_template', { templateId: 'welcome', tag: 'live', version: 1 });
    const versions = await call('list_template_versions', { templateId: 'welcome' });
    expect(JSON.stringify(versions)).toContain('live');

    const opened = await call('open_template', { templateId: 'welcome', version: 'live', draftId: 'welcome-edit' });
    expect(opened.templateVersion).toBe(1);
    const tpl = await call('render_email', { template: { id: 'welcome', version: 'live' }, data: { item: { name: 'Ana' } }, includeHtml: false });
    expect(tpl.versions.template.version).toBe(1);

    const drafts = await call('list_drafts');
    expect(JSON.stringify(drafts)).toContain('welcome-edit');
    expect((await readdir(join(dir, 'templates'))).length).toBeGreaterThan(0);
  });

  it('publishes, tags and applies themes, and saves components', async () => {
    expect((await call('publish_theme', { themeId: 'acme', name: 'Acme', theme: { tokens: { color: { primary: '#0a7' } } } })).version).toBe(1);
    await call('tag_theme', { themeId: 'acme', tag: 'stable', version: 1 });
    const theme = await call('get_theme', { themeId: 'acme', version: 'stable' });
    expect(theme.resolved.tokens.color.primary).toBe('#0a7');
    expect((await call('get_theme', { themeId: 'base' })).stored).toBeTruthy();

    await call('create_design', { draftId: 'd1' });
    await call('set_theme', { draftId: 'd1', themeId: 'acme', version: 'stable' });
    const row = await call('add_row', { draftId: 'd1', row: { blocks: [[{ type: 'button' }]] } });
    const r = await call('render_email', { draftId: 'd1', includeHtml: true });
    expect(r.versions.theme).toBeTruthy();
    expect(r.html.toLowerCase()).toContain('#00aa77');

    const comp = await call('save_rows_as_component', { draftId: 'd1', rowIds: [row.id], componentId: 'cta', name: 'CTA', link: true });
    expect(comp.version).toBe(1);
    expect(comp.linkedRowId).toBeTruthy();
    expect(JSON.stringify(await call('list_components'))).toContain('cta');
    await call('save_template', { draftId: 'd1', templateId: 't1', name: 'T1' });
    expect(JSON.stringify(await call('find_theme_usages', { themeId: 'acme' }))).toContain('t1');
    expect(JSON.stringify(await call('find_component_usages', { componentId: 'cta' }))).toContain('t1');
  });

  it('returns clear errors and refuses unsafe ids', async () => {
    expect(await callError('get_outline', { draftId: 'nope' })).toMatch(/^not_found/);
    expect(await callError('create_design', { draftId: '../escape' })).toMatch(/invalid_input/);
    await call('create_design', { draftId: 'x' });
    expect(await callError('create_design', { draftId: 'x' })).toMatch(/already exists/);
    expect(await callError('remove_row', { draftId: 'x', rowId: 'missing' })).toMatch(/^not_found/);
    expect(await callError('apply_operations', { draftId: 'x', steps: [{ op: 'add_row' }, { op: 'remove_row', input: { rowId: 'zz' } }] })).toMatch(/Step 2/);
    expect((await call('get_outline', { draftId: 'x' })).rows ?? []).toHaveLength(0);
  });

  it('serves the prompts and the guide', async () => {
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(['design_email', 'make_theme']);
    const p = await client.getPrompt({ name: 'design_email', arguments: { goal: 'Confirm a booking' } });
    expect((p.messages[0].content as { text: string }).text).toContain('Confirm a booking');
    const t = await client.getPrompt({ name: 'make_theme', arguments: { brand: 'Acme' } });
    expect((t.messages[0].content as { text: string }).text).toContain('publish_theme');
    const g = await client.readResource({ uri: 'mailblocks://guide' });
    expect((g.contents[0] as { text: string }).text).toContain('draftId');
    expect(client.getInstructions()).toContain('mailblocks');
  });
});
