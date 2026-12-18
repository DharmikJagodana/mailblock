import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { OPERATIONS } from '@mailblock/core/api';
import { createMailblocksServer } from '../src';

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
  const server = createMailblocksServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
});
afterEach(async () => {
  await client.close();
});

describe('mailblocks MCP server', () => {
  it('lists every registry operation plus render and check tools, and no storage tools', async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    for (const op of OPERATIONS) expect(names).toContain(op.name);
    for (const n of ['render_email', 'check_email', 'apply_operations', 'import_design', 'get_base_theme']) expect(names).toContain(n);
    for (const n of ['list_drafts', 'get_design', 'save_template', 'publish_theme', 'tag_component', 'find_theme_usages', 'list_templates']) expect(names).not.toContain(n);
    expect(new Set(names).size).toBe(names.length);
    for (const t of tools) expect(t.inputSchema.type).toBe('object');
    expect(tools.find((t) => t.name === 'add_row')!.inputSchema.required).toContain('design');
  });

  it('designs, writes, checks and renders an email, passing the design along', async () => {
    let { design } = await call('create_design');
    expect(design.rows).toEqual([]);

    const batch = await call('apply_operations', {
      design,
      steps: [
        { op: 'add_row', input: { row: { columns: [1], variant: 'hero', blocks: [[{ type: 'heading', props: { html: 'Hi' } }, { type: 'button' }]] } } },
        { op: 'add_row', input: { row: { columns: [1, 1] } } },
      ],
    });
    expect(batch.ids).toHaveLength(2);
    design = batch.design;
    expect(batch.outline.rows).toHaveLength(2);

    const fields = await call('get_content_fields', { design });
    expect(JSON.stringify(fields)).toContain('email.subject');

    design = (await call('set_content', { design, content: { 'email.subject': 'Welcome aboard, {{item.name}}', 'email.preheader': 'Your account is ready' } })).design;

    const rendered = await call('render_email', { design, data: { item: { name: 'Sam' } } });
    expect(rendered.ok).toBe(true);
    expect(rendered.subject).toBe('Welcome aboard, Sam');
    expect(rendered.html).toContain('<!doctype html>');
    expect(Array.isArray(rendered.clientIssues)).toBe(true);

    const slim = await call('render_email', { design, includeHtml: false });
    expect(slim.html).toBeUndefined();

    const checked = await call('check_email', { design });
    expect(checked.quality).toBeTruthy();
    expect(checked.clients.byClient).toBeTruthy();

    const imported = await call('import_design', { design });
    expect(imported.outline.rows).toHaveLength(2);
  });

  it('renders with theme JSON and shows the base theme', async () => {
    let { design } = await call('create_design');
    design = (await call('add_row', { design, row: { blocks: [[{ type: 'button' }]] } })).design;
    const r = await call('render_email', { design, theme: { tokens: { color: { primary: '#0a7' } } } });
    expect(r.html.toLowerCase()).toContain('#00aa77');
    expect((await call('get_base_theme')).theme).toBeTruthy();
  });

  it('returns clear errors', async () => {
    expect(await callError('get_outline', {})).toMatch(/invalid_input/);
    expect(await callError('add_row', { design: { nope: true } })).toMatch(/invalid_input/);
    const { design } = await call('create_design');
    expect(await callError('remove_row', { design, rowId: 'missing' })).toMatch(/^not_found/);
    expect(await callError('apply_operations', { design, steps: [{ op: 'add_row' }, { op: 'remove_row', input: { rowId: 'zz' } }] })).toMatch(/Step 2/);
  });

  it('serves the prompts and the guide', async () => {
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(['design_email', 'make_theme']);
    const p = await client.getPrompt({ name: 'design_email', arguments: { goal: 'Confirm a booking' } });
    expect((p.messages[0].content as { text: string }).text).toContain('Confirm a booking');
    const t = await client.getPrompt({ name: 'make_theme', arguments: { brand: 'Acme' } });
    expect((t.messages[0].content as { text: string }).text).toContain('get_base_theme');
    const g = await client.readResource({ uri: 'mailblocks://guide' });
    expect((g.contents[0] as { text: string }).text).toContain('stores nothing');
    expect(client.getInstructions()).toContain('mailblocks');
  });
});
