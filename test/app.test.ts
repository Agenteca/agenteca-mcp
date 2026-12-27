import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { CATALOG_APP_URI, createServer, MCP_APP_MIME_TYPE, SERVER_VERSION, toolEnum } from '../src/server.js';

const HTML = readFileSync(new URL('../app/catalog.html', import.meta.url), 'utf8');

describe('catalog app (MCP Apps)', () => {
  it('is declared as a UI resource and linked to the tools that show it', async () => {
    const server = createServer({ client: { bin: 'ahub-absent' } });
    const client = new Client({ name: 'test', version: '1.0.0' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const { resources } = await client.listResources();
    expect(resources).toEqual([
      expect.objectContaining({ uri: CATALOG_APP_URI, mimeType: 'text/html;profile=mcp-app' }),
    ]);
    const read = await client.readResource({ uri: CATALOG_APP_URI });
    expect(read.contents[0]).toMatchObject({
      mimeType: MCP_APP_MIME_TYPE,
      _meta: { ui: { prefersBorder: true } },
    });
    expect(String((read.contents[0] as { text: string }).text)).toContain("request('ui/initialize'");
    const { tools } = await client.listTools();
    const linked = tools.filter(
      (t) => (t._meta as { ui?: { resourceUri?: string } } | undefined)?.ui?.resourceUri === CATALOG_APP_URI,
    );
    expect(linked.map((t) => t.name).sort()).toEqual([
      'catalog_browse',
      'package_info',
      'package_install',
      'package_remove',
      'package_update',
    ]);
    await client.close();
  });
});

/** The app in a fake host: records what it sends, and lets the test answer. */
function host() {
  const sent: any[] = [];
  const dom = new JSDOM(HTML, {
    runScripts: 'dangerously',
    beforeParse(window) {
      (window as any).ResizeObserver = class {
        observe() {}
      };
      window.parent.postMessage = ((message: unknown) => sent.push(message)) as never;
    },
  });
  const { window } = dom;
  const deliver = (data: unknown) =>
    window.dispatchEvent(
      new window.MessageEvent('message', { data, source: window as unknown as MessageEventSource }),
    );
  const lastRequest = (method: string) => [...sent].reverse().find((m) => m.method === method);
  const answer = (method: string, result: unknown) =>
    deliver({ jsonrpc: '2.0', id: lastRequest(method).id, result });
  const text = () => window.document.getElementById('app')!.textContent!.replace(/\s+/g, ' ');
  const click = (label: string) => {
    const button = [...window.document.querySelectorAll('button')].find(
      (b) => b.textContent!.trim() === label,
    );
    if (!button) throw new Error(`no button "${label}" in: ${text()}`);
    button.click();
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  return { window, sent, deliver, lastRequest, answer, text, click, tick };
}

const CATALOG = {
  structuredContent: {
    data: {
      query: '',
      results: [
        {
          name: 'demo',
          registry: 'tests',
          source: 'acme/demo',
          version: '1.0.0',
          tools: ['claude'],
          description: '<img src=x onerror="alert(1)">Reviews diffs',
          webUrl: 'https://agenteca.example/packages/1',
          stars: 1234,
          rating: { average: 4.5, count: 12 },
          installs: 5678,
        },
      ],
      failures: [],
    },
    warnings: [],
  },
  content: [{ type: 'text', text: '**demo**' }],
};
const PLAN = {
  planHash: 'a'.repeat(64),
  targets: ['claude'],
  files: [{ path: '.claude/skills/demo/SKILL.md', action: 'create' }],
  removals: [],
  configFiles: [],
  executables: [],
  conflicts: [],
  scan: { blocked: false, summary: { critical: 0, warning: 0, info: 0 }, findings: [] },
};

describe('catalog app in a host', () => {
  it('shakes hands, follows the theme and language of the host, and shows the catalog as text only', async () => {
    const h = host();
    const init = h.lastRequest('ui/initialize');
    expect(init.params.protocolVersion).toBe('2026-01-26');
    expect(init.params.appInfo.version).toBe(SERVER_VERSION);
    h.answer('ui/initialize', { hostContext: { theme: 'dark', locale: 'fr-FR' } });
    await h.tick();
    expect(h.sent.some((m) => m.method === 'ui/notifications/initialized')).toBe(true);
    expect(h.window.document.documentElement.dataset.theme).toBe('dark');

    h.deliver({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: CATALOG });
    expect(h.text()).toContain('demo');
    expect(h.window.document.querySelector('img')).toBeNull();
    expect(h.text()).toContain('<img src=x onerror="alert(1)">Reviews diffs');
    expect(h.text()).toContain('Installer');
    // Rating and GitHub stars, read out in the language of the host.
    const pops = [...h.window.document.querySelectorAll('.pop')].map((e) => e.getAttribute('aria-label'));
    expect(pops).toEqual([
      'Noté 4,5 sur 5 (12)',
      '1\u202f234 étoiles sur GitHub',
      '5\u202f678 installations',
    ]);
  });

  it('names no branch as a version, and offers the 16 tools', async () => {
    const h = host();
    h.answer('ui/initialize', { hostContext: { locale: 'en' } });
    await h.tick();
    const [demo] = CATALOG.structuredContent.data.results;
    const show = (change: object) =>
      h.deliver({
        jsonrpc: '2.0',
        method: 'ui/notifications/tool-result',
        params: { structuredContent: { data: { query: '', results: [{ ...demo, ...change }] } } },
      });
    show({ version: 'main', tools: [...toolEnum.options] });
    expect(h.text()).not.toContain('main');
    expect(h.text()).toContain('All 16 tools');
    show({ version: '1.2.0', tools: ['claude', 'qwen'] });
    expect(h.text()).toContain('1.2.0');
    expect(h.window.document.querySelector('.dots')!.getAttribute('aria-label')).toBe(
      'Claude Code, Qwen Code',
    );

    const pills = () => [...h.window.document.querySelectorAll('.pill')].map((e) => e.textContent!.trim());
    expect(pills()).toEqual([
      'All tools',
      'Claude Code',
      'Codex',
      'Copilot',
      'Cursor',
      'Gemini CLI',
      'More tools (11)',
    ]);
    h.click('More tools (11)');
    expect(pills()).toHaveLength(18);
    h.click('ZCode');
    expect(h.lastRequest('tools/call').params).toEqual({
      name: 'catalog_search',
      arguments: { query: '', tool: 'zcode' },
    });
    // Closed again, the list keeps the tool in use.
    h.click('Fewer tools');
    expect(pills().slice(-2)).toEqual(['ZCode', 'More tools (10)']);
  });

  it('installs only after the user applies the plan it asked for', async () => {
    const h = host();
    h.answer('ui/initialize', { hostContext: { locale: 'en' } });
    await h.tick();
    h.deliver({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: CATALOG });

    h.click('Install');
    const planCall = h.lastRequest('tools/call');
    expect(planCall.params).toEqual({ name: 'package_install', arguments: { packages: ['demo@tests'] } });
    h.answer('tools/call', { structuredContent: { data: PLAN } });
    await h.tick();
    expect(h.text()).toContain('.claude/skills/demo/SKILL.md');

    h.click('Apply this plan');
    const applyCall = h.lastRequest('tools/call');
    expect(applyCall.params).toEqual({
      name: 'package_install',
      arguments: { packages: ['demo@tests'], planHash: 'a'.repeat(64) },
    });
    h.answer('tools/call', {
      structuredContent: { data: { ...PLAN, result: { written: ['x'], removed: [] } } },
    });
    await h.tick();
    expect(h.text()).toContain('Done: 1 file(s) written, 0 removed.');
  });

  it('only shows a plan opened by the model: applying it stays with the model', async () => {
    const h = host();
    h.answer('ui/initialize', {});
    await h.tick();
    const item = { kind: 'mcp', target: 'claude', detail: 'http' };
    const executables = [
      { ...item, name: 'tracker', command: 'https://tracker.example/mcp' },
      { ...item, name: 'slack', command: 'https://mcp.slack.com/mcp', alreadyInstalled: true },
    ];
    h.deliver({
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: { structuredContent: { data: { ...PLAN, executables } } },
    });
    expect(h.text()).toContain('https://tracker.example/mcp');
    // Of a package already in place.
    expect(h.text()).not.toContain('slack');
    expect(h.text()).toContain('Plan — nothing is written yet');
    expect([...h.window.document.querySelectorAll('button')].map((b) => b.textContent)).not.toContain(
      'Apply this plan',
    );
  });

  it('opens the page of a package through the host', async () => {
    const h = host();
    h.answer('ui/initialize', {});
    await h.tick();
    h.deliver({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: CATALOG });
    h.window.document.querySelector<HTMLButtonElement>('button.name')!.click();
    expect(h.lastRequest('tools/call').params).toEqual({
      name: 'package_info',
      arguments: { package: 'demo@tests' },
    });
    h.answer('tools/call', {
      structuredContent: {
        data: {
          name: 'demo',
          dep: 'acme/demo',
          contents: {
            skills: ['review'],
            agents: [],
            commands: [],
            instructions: [],
            hooks: [],
            mcpServers: [],
          },
          mcpServers: [],
          scan: { blocked: false, summary: { critical: 0, warning: 0 }, findings: [] },
          files: [],
        },
      },
    });
    await h.tick();
    h.click('See on Agenteca ↗');
    expect(h.lastRequest('ui/open-link').params).toEqual({ url: 'https://agenteca.example/packages/1' });
  });

  it('names an extension of a private space by its reference, and does not install what the space refuses', async () => {
    const h = host();
    h.answer('ui/initialize', { hostContext: { locale: 'en' } });
    await h.tick();
    const [demo] = CATALOG.structuredContent.data.results;
    const reference = 'space:acme-1a2b3c4d/12';
    const result = (data: object) => ({ structuredContent: { data } });
    h.deliver({
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: result({
        query: '',
        results: [
          { ...demo, registry: 'acme-1a2b3c4d', reference, space: { slug: 'acme-1a2b3c4d', name: 'Acme' } },
        ],
        limits: [{ space: 'acme-1a2b3c4d', name: 'Acme', rule: 'accepted' }],
        hidden: 7,
      }),
    });
    expect(h.text()).toContain('Private space “Acme”');
    expect(h.text()).toContain('only the extensions it has accepted. Not shown: 7.');
    h.click('Install');
    expect(h.lastRequest('tools/call').params.arguments).toEqual({ packages: [reference] });
    h.answer('tools/call', {
      isError: true,
      structuredContent: { error: { code: 'NOT_ACCEPTED', message: 'Not accepted by Acme' } },
      content: [{ type: 'text', text: 'Error NOT_ACCEPTED' }],
    });
    await h.tick();
    expect(h.text()).toContain('Not accepted by Acme');

    const contents = { skills: [], agents: [], commands: [], instructions: [], hooks: [], mcpServers: [] };
    h.deliver({
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: result({
        name: 'demo',
        dep: 'acme/demo',
        contents,
        mcpServers: [],
        scan: { blocked: false, summary: {}, findings: [] },
        files: [],
        refused: { space: 'acme-1a2b3c4d', name: 'Acme', rule: 'accepted' },
      }),
    });
    expect(h.text()).toContain('An administrator of the space can accept it.');
    const install = [...h.window.document.querySelectorAll('button')].find(
      (b) => b.textContent === 'Install',
    )!;
    expect(install.disabled).toBe(true);
  });
});
