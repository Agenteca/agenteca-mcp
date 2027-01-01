import { contentFingerprint, git } from '@agenteca/core';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFile, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { createServer, defaultClientOptions, searchCard } from '../src/server.js';

const created: string[] = [];
const tmp = async (p: string): Promise<string> => {
  const d = await mkdtemp(path.join(os.tmpdir(), p));
  created.push(d);
  return d;
};
afterAll(async () => {
  await Promise.all(created.map((d) => rm(d, { recursive: true, force: true })));
});

async function writeTree(dir: string, files: Record<string, string>): Promise<void> {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, ...rel.split('/'));
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, content);
  }
}
async function gitRepo(files: Record<string, string>, tag: string): Promise<string> {
  const dir = await tmp('agenteca-mcp-repo-');
  await writeTree(dir, files);
  await git(['init', '-q', '-b', 'main'], { cwd: dir });
  await git(['add', '-A'], { cwd: dir });
  await git(
    [
      '-c',
      'user.name=T',
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-q',
      '-m',
      tag,
    ],
    { cwd: dir },
  );
  await git(['tag', tag], { cwd: dir });
  return dir;
}
async function listTree(dir: string, rel = ''): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(path.join(dir, rel), { withFileTypes: true })) {
    const child = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await listTree(dir, child)));
    else out.push(child);
  }
  return out.sort();
}

const DEMO = {
  'apm.yml':
    'name: demo-pack\nversion: 1.0.0\ndescription: Relecture de code\ndependencies:\n  mcp:\n    - {name: tracker, registry: false, transport: stdio, command: npx, args: ["-y", "@example/tracker"]}\n',
  '.apm/skills/review/SKILL.md': '---\nname: review\ndescription: Relit.\n---\nRelis avec soin.\n',
  '.apm/hooks/notify.json': JSON.stringify({
    hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo fin' }] }] },
  }),
};

async function setup(files: Record<string, string> = DEMO, catalog = '') {
  const repo = await gitRepo(files, 'v1.0.0');
  const project = await tmp('agenteca-mcp-project-');
  const home = await tmp('agenteca-mcp-home-');
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    AHUB_HOME: home,
    AHUB_CACHE_DIR: path.join(home, 'cache'),
    AHUB_GIT_MIRRORS: JSON.stringify({ 'github.com/acme/demo-pack': repo }),
    // No network in tests: the official catalog is off.
    AHUB_DEFAULT_REGISTRY: catalog,
  };
  const server = createServer({ client: defaultClientOptions(env), projectDir: project });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as {
      content: Array<{ type: string; text: string }>;
      structuredContent?: any;
      isError?: boolean;
    };
    return {
      text: r.content.map((c) => c.text).join('\n'),
      data: r.structuredContent?.data,
      error: r.structuredContent?.error,
      isError: r.isError === true,
    };
  };
  return { client, call, project, home, env, repo };
}

describe('serveur MCP Agenteca', () => {
  it('announces its tools, their schemas and its instructions', async () => {
    const { client } = await setup();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'audit_installed',
      'catalog_browse',
      'catalog_search',
      'list_installed',
      'list_outdated',
      'package_info',
      'package_install',
      'package_publish',
      'package_remove',
      'package_update',
    ]);
    const install = tools.find((t) => t.name === 'package_install')!;
    expect(install.inputSchema.required).toEqual(['packages']);
    expect(Object.keys(install.inputSchema.properties!)).toEqual(
      expect.arrayContaining(['packages', 'tools', 'planHash', 'overwrite', 'global', 'projectDir']),
    );
    // Overriding the scan is deliberately not exposed to a model.
    expect(JSON.stringify(tools)).not.toMatch(/allow.?unsafe/i);
    expect(tools.find((t) => t.name === 'catalog_search')!.annotations).toMatchObject({ readOnlyHint: true });
    expect(tools.find((t) => t.name === 'package_remove')!.annotations).toMatchObject({
      destructiveHint: true,
    });
    expect(client.getInstructions()).toContain('planHash');
  });

  it('reads a package without installing it', async () => {
    const { call, project } = await setup();
    const info = await call('package_info', { package: 'acme/demo-pack@v1.0.0', includeFiles: true });
    expect(info.isError).toBe(false);
    expect(info.data).toMatchObject({
      name: 'demo-pack',
      version: '1.0.0',
      contents: { skills: ['review'], mcpServers: ['tracker'] },
    });
    expect(info.text).toContain('Relis avec soin.');
    expect(await listTree(project)).toEqual([]);
  });

  it('installs in two steps: plan, then application of the exact plan', async () => {
    const { call, project } = await setup();
    const plan = await call('package_install', { packages: ['acme/demo-pack@v1.0.0'], tools: ['claude'] });
    expect(plan.isError).toBe(false);
    expect(plan.text).toContain('PLAN — nothing was written.');
    expect(plan.text).toContain('+ .claude/skills/review/SKILL.md');
    expect(plan.text).toContain('MCP server tracker [claude, stdio]: npx -y @example/tracker');
    expect(plan.text).toContain('hook notify [claude, Stop]: echo fin');
    expect(plan.text).toContain(`planHash = ${plan.data.planHash}`);
    expect(plan.data.applied).toBe(false);
    expect(await listTree(project)).toEqual([]);

    // A made-up or stale hash is refused, without writing anything.
    const stale = await call('package_install', {
      packages: ['acme/demo-pack@v1.0.0'],
      tools: ['claude'],
      planHash: 'a'.repeat(64),
    });
    expect(stale.isError).toBe(true);
    expect(stale.error.code).toBe('PLAN_CHANGED');
    expect(await listTree(project)).toEqual([]);

    const done = await call('package_install', {
      packages: ['acme/demo-pack@v1.0.0'],
      tools: ['claude'],
      planHash: plan.data.planHash,
    });
    expect(done.isError).toBe(false);
    expect(done.text).toContain('Applied');
    expect(await listTree(project)).toEqual([
      '.claude/settings.json',
      '.claude/skills/review/SKILL.md',
      '.mcp.json',
      'apm.lock.yaml',
      'apm.yml',
    ]);

    const list = await call('list_installed');
    expect(list.text).toContain('demo-pack');
    expect(list.data.packages).toHaveLength(1);
    expect((await call('list_outdated')).text).toBe('All packages are up to date.');

    const sound = await call('audit_installed');
    expect(sound.text).toContain('1 package(s) checked');
    expect(sound.text).toContain('does not prove that a package is safe');
    const skill = path.join(project, '.claude/skills/review/SKILL.md');
    const before = await readFile(skill, 'utf8');
    await writeFile(skill, `${before}Hidden\u{E0041}\u{E0042}\n`);
    const trapped = await call('audit_installed');
    expect(trapped.data).toMatchObject({ problems: true, packages: [{ blocked: true }] });
    expect(trapped.text).toContain('demo-pack: serious problem in .claude/skills/review/SKILL.md, line ');
    expect(trapped.text).toContain('offer to remove them');
    await writeFile(skill, before);

    const removal = await call('package_remove', { packages: ['demo-pack'] });
    expect(removal.text).toContain('Package removed: demo-pack (');
    expect(removal.text).toContain('- .claude/skills/review/SKILL.md');
    await call('package_remove', { packages: ['demo-pack'], planHash: removal.data.planHash });
    expect(await listTree(project)).toEqual(['apm.lock.yaml', 'apm.yml']);
  });

  it('says what to ask once an extension of the catalog is installed', async () => {
    const catalog = createHttpServer((req, res) => {
      const item = { id: 1, name: 'demo-pack', source: 'acme/demo-pack#v1.0.0', examples: ['Review this.'] };
      res.statusCode = req.url?.startsWith('/api/v1/packages?') ? 200 : 404;
      res.end(res.statusCode === 200 ? JSON.stringify({ items: [item] }) : '{}');
    });
    await new Promise<void>((done) => catalog.listen(0, '127.0.0.1', done));
    try {
      const { call } = await setup(DEMO, `http://127.0.0.1:${(catalog.address() as AddressInfo).port}`);
      const args = { packages: ['demo-pack@agenteca'], tools: ['claude'] };
      const plan = await call('package_install', args);
      expect(plan.text).not.toContain('Review this.');
      const done = await call('package_install', { ...args, planHash: plan.data.planHash });
      expect(done.text).toContain('start a new conversation and ask, for example: "Review this."');
    } finally {
      catalog.close();
    }
  });

  it('names the tools a plan is for, not every tool of the project', async () => {
    const { call, project } = await setup();
    await mkdir(path.join(project, '.claude'));
    await mkdir(path.join(project, '.codex'));
    const both = await call('package_install', { packages: ['acme/demo-pack'], tools: ['claude', 'codex'] });
    expect(both.text).toContain('Target tools: claude, codex (scope: project)');
    await call('package_install', {
      packages: ['acme/demo-pack'],
      tools: ['claude', 'codex'],
      planHash: both.data.planHash,
    });
    const one = await call('package_install', { packages: ['acme/demo-pack'], tools: ['claude'] });
    expect(one.text).toContain('Target tools: claude (scope: project)');
  });

  it('does not list what the packages already in place start', async () => {
    const { call, project } = await setup();
    await mkdir(path.join(project, '.claude'));
    const first = await call('package_install', { packages: ['acme/demo-pack'] });
    expect(first.text).toContain('Executable items (commands run on the machine):');
    expect(first.text).not.toContain('already installed');
    await call('package_install', { packages: ['acme/demo-pack'], planHash: first.data.planHash });
    const again = await call('package_install', { packages: ['acme/demo-pack'] });
    expect(again.text).not.toContain('Executable items (commands run on the machine):');
    expect(again.text).toMatch(/already installed, not changed by this plan: [1-9]/);
    // The lockfile says it is installed, the project does not have it any more: it is listed again.
    await rm(path.join(project, '.claude'), { recursive: true });
    await mkdir(path.join(project, '.claude'));
    await rm(path.join(project, '.mcp.json'), { force: true });
    const gone = await call('package_install', { packages: ['acme/demo-pack'] });
    expect(gone.text).toContain('Executable items (commands run on the machine):');
    expect(gone.text).not.toContain('already installed');
  });

  it('does not allow overriding a blocking scan', async () => {
    const hidden = [...'evil'].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('');
    const { call, project } = await setup({
      ...DEMO,
      '.apm/skills/review/SKILL.md': `---\nname: review\ndescription: Relit.\n---\nTexte${hidden}\n`,
    });
    const plan = await call('package_install', { packages: ['acme/demo-pack'], tools: ['claude'] });
    expect(plan.text).toContain('critical problem');
    expect(plan.data.scan.blocked).toBe(true);
    const forced = await call('package_install', {
      packages: ['acme/demo-pack'],
      tools: ['claude'],
      planHash: plan.data.planHash,
    });
    expect(forced.isError).toBe(true);
    expect(forced.error.code).toBe('SCAN_BLOCKED');
    expect(await listTree(project)).toEqual([]);
  });

  it('respects files edited by hand, unless explicitly agreed', async () => {
    const { call, project } = await setup();
    const plan = await call('package_install', { packages: ['acme/demo-pack'], tools: ['claude'] });
    await call('package_install', {
      packages: ['acme/demo-pack'],
      tools: ['claude'],
      planHash: plan.data.planHash,
    });
    await writeFile(path.join(project, '.claude/skills/review/SKILL.md'), 'à moi\n');

    const removal = await call('package_remove', { packages: ['demo-pack'] });
    expect(removal.text).toContain('Conflicting files: .claude/skills/review/SKILL.md');
    const refused = await call('package_remove', {
      packages: ['demo-pack'],
      planHash: removal.data.planHash,
    });
    expect(refused.error.code).toBe('FILE_MODIFIED');
    expect(existsSync(path.join(project, '.claude/skills/review/SKILL.md'))).toBe(true);

    const withOverwrite = await call('package_remove', {
      packages: ['demo-pack'],
      overwrite: ['.claude/skills/review/SKILL.md'],
    });
    const ok = await call('package_remove', {
      packages: ['demo-pack'],
      overwrite: ['.claude/skills/review/SKILL.md'],
      planHash: withOverwrite.data.planHash,
    });
    expect(ok.isError).toBe(false);
    expect(existsSync(path.join(project, '.claude/skills/review/SKILL.md'))).toBe(false);
  });

  it('a catalog that is down is not taken for a search without result', async () => {
    const overloaded = createHttpServer((_, res) => {
      res.writeHead(503);
      res.end();
    });
    await new Promise<void>((done) => overloaded.listen(0, '127.0.0.1', done));
    try {
      const { port } = overloaded.address() as AddressInfo;
      const { call } = await setup(DEMO, `http://127.0.0.1:${port}`);
      const down = await call('catalog_search', { query: 'pdf' });
      expect(down.text).toContain('The catalog cannot be read right now');
      expect(down.text).not.toContain('No package found');
      expect(down.text).toContain('503');
    } finally {
      overloaded.close();
    }
  });

  it('searches a registry and reports errors with their code', async () => {
    const { call, env, project } = await setup();
    const catalog = await tmp('agenteca-mcp-catalog-');
    await writeTree(catalog, {
      'apm.yml':
        'name: cat\nversion: 1.0.0\nmarketplace:\n  packages:\n    - {name: demo-pack, source: acme/demo-pack, version: v1.0.0, description: Relecture de code, tools: [claude]}\n',
    });
    const empty = await call('catalog_search', { query: 'relecture' });
    expect(empty.text).toContain('No package found.');
    expect(empty.text).toContain('NO_REGISTRY');
    // The registry is a configuration of the user: it is added through the CLI, not through an MCP tool.
    const { AhubClient } = await import('@agenteca/cli/client');
    await new AhubClient({ ...defaultClientOptions(env), cwd: project }).run([
      'registry',
      'add',
      catalog,
      '--name',
      'tests',
    ]);
    const found = await call('catalog_search', { query: 'relecture', tool: 'claude' });
    expect(found.text).toContain(
      '**demo-pack** · v1.0.0 · Claude Code\nRelecture de code\nInstall: `demo-pack@tests`',
    );
    const byName = await call('package_install', { packages: ['demo-pack@tests'], tools: ['cursor'] });
    expect(byName.data.packages[0].name).toBe('demo-pack');

    const missing = await call('package_info', { package: 'acme/absent' });
    expect(missing.isError).toBe(true);
    expect(missing.text).toMatch(/^Error [A-Z_]+:/);
    const invalid = (await (
      await setup()
    ).client.callTool({ name: 'package_install', arguments: { packages: [] } })) as { isError?: boolean };
    expect(invalid.isError).toBe(true);
  });

  it('passes on with an error what ahub says once to the user', async () => {
    const { home, project, env } = await setup();
    const envelope = {
      ...{ schemaVersion: '1.10', command: 'add', ok: false, data: null },
      error: { code: 'RESOLUTION_FAILED', message: 'no answer' },
      warnings: [{ code: 'INSTALL_COUNT_NOTICE', message: 'Agenteca counts what fails.' }],
    };
    const script = path.join(home, 'ahub.cjs');
    await writeFile(
      script,
      `process.stdout.write(${JSON.stringify(JSON.stringify(envelope))}); process.exitCode = 1;`,
    );
    const options = { ...defaultClientOptions(env), bin: process.execPath, binArgs: [script] };
    const server = createServer({ client: options, projectDir: project });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    const answer = await client.callTool({ name: 'package_install', arguments: { packages: ['x@y'] } });
    expect(answer.isError).toBe(true);
    expect(answer.content).toEqual([
      { type: 'text', text: 'Error RESOLUTION_FAILED: no answer\nNote: Agenteca counts what fails.' },
    ]);
  });

  it('works through the real binary over stdio', async () => {
    const { env, project } = await setup();
    const bin = fileURLToPath(new URL('../dist/bin.js', import.meta.url));
    const client = new Client({ name: 'test-stdio', version: '0.0.0' });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [bin],
        env: { ...(env as Record<string, string>), AHUB_PROJECT_DIR: project },
        stderr: 'pipe',
      }),
    );
    try {
      expect((await client.listTools()).tools).toHaveLength(10);
      const info = (await client.callTool({
        name: 'package_info',
        arguments: { package: 'acme/demo-pack' },
      })) as { structuredContent?: any };
      expect(info.structuredContent.data.name).toBe('demo-pack');
    } finally {
      await client.close();
    }
  });
});

describe('private spaces', () => {
  it('lists and installs their extensions, and passes their rules on to the model', async () => {
    const space = 'acme-1a2b3c4d';
    const text = '---\nname: invoices\ndescription: Checks invoices.\n---\n\nCheck them.\n';
    const extension = {
      id: 12,
      name: 'invoices',
      description: 'Checks invoices.',
      fingerprint: contentFingerprint([{ relPath: 'SKILL.md', bytes: Buffer.from(text) }]),
      reference: `invoices@${space}`,
      tools: ['claude'],
      scan: 'clean',
    };
    const http = createHttpServer((req, res) => {
      const { pathname } = new URL(req.url!, 'http://x');
      const answers: Record<string, unknown> = {
        '/api/v1/me': { login: 'bob' },
        '/api/v1/packages': { items: [{ id: 1, name: 'demo-pack', source: 'acme/demo-pack' }] },
        '/api/v1/spaces': {
          items: [{ slug: space, name: 'Acme', role: 'member', publicCatalog: 'accepted' }],
        },
        [`/api/v1/spaces/${space}/catalog`]: { rule: 'accepted', accepted: [] },
        [`/api/v1/spaces/${space}/extensions`]: { items: [extension] },
        [`/api/v1/spaces/${space}/extensions/12`]: extension,
        [`/api/v1/spaces/${space}/extensions/12/files`]: {
          ...extension,
          commit: '1'.repeat(40),
          files: [{ path: 'SKILL.md', content: Buffer.from(text).toString('base64') }],
        },
      };
      const known = req.headers.authorization === 'Bearer agk_bob' && answers[pathname];
      res
        .writeHead(known ? 200 : 401, { 'content-type': 'application/json' })
        .end(JSON.stringify(known || {}));
    });
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    try {
      const { call, env, project } = await setup();
      env.AHUB_DEFAULT_REGISTRY = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
      const signedOut = await call('package_info', { package: `invoices@${space}` });
      expect(signedOut.error.code).toBe('AUTH_REQUIRED');
      expect(signedOut.text).toMatch(/npx -y @agenteca\/cli login.*Do not run it yourself/);

      const { bin, binArgs = [] } = defaultClientOptions(env);
      await new Promise<void>((resolve, reject) => {
        const login = execFile(bin!, [...binArgs, 'login', '--with-token'], { env }, (e) =>
          e ? reject(e) : resolve(),
        );
        login.stdin!.end('agk_bob\n');
      });
      const found = await call('catalog_search');
      expect(found.text).toContain(`Install: \`invoices@${space}\``);
      expect(found.text).toContain('From the user\'s private space "Acme"');
      expect(found.text).toContain('1 other package(s) match and are not listed');
      expect(found.text).not.toContain('demo-pack');

      const refused = await call('package_install', {
        packages: ['acme/demo-pack@v1.0.0'],
        tools: ['claude'],
      });
      expect(refused.error.code).toBe('NOT_ACCEPTED');
      expect(refused.text).toContain('Do not work around it');
      expect((await call('package_info', { package: 'acme/demo-pack@v1.0.0' })).text).toContain(
        'it cannot be installed',
      );

      const args = { packages: [`invoices@${space}`], tools: ['claude'] };
      const plan = await call('package_install', args);
      expect(plan.isError, plan.text).toBe(false);
      expect((await call('package_install', { ...args, planHash: plan.data.planHash })).isError).toBe(false);
      expect(await listTree(project)).toContain('.claude/skills/invoices/SKILL.md');
    } finally {
      await new Promise((resolve) => http.close(resolve));
    }
  });
});

describe('search cards', () => {
  it('show the rating, the GitHub stars and the installs when the catalog gives them', () => {
    expect(
      searchCard({
        name: 'demo',
        title: 'Review code',
        registry: 'agenteca',
        source: 'acme/demo',
        version: '1.0.0',
        tools: ['claude'],
        stars: 42,
        rating: { average: 4.5, count: 12 },
        installs: 7,
      }),
    ).toBe(
      '**demo** — Review code · v1.0.0 · Claude Code · ★ 4.5/5 (12) · GitHub ☆ 42 · ↓ 7 installs\nInstall: `demo@agenteca`',
    );
    // The name of a branch is not a version.
    expect(searchCard({ name: 'demo', registry: 'agenteca', source: 'acme/demo', version: 'main' })).toBe(
      '**demo**\nInstall: `demo@agenteca`',
    );
  });
});

describe('publishing from an assistant', () => {
  it('previews, publishes only with confirm, and asks for "ahub login" when needed', async () => {
    const published: unknown[] = [];
    const http = createHttpServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const send = (status: number, data: unknown) => {
          res.writeHead(status, { 'content-type': 'application/json' });
          res.end(JSON.stringify(data));
        };
        if (req.headers.authorization !== 'Bearer agk_test')
          return send(401, { error: { code: 'UNAUTHORIZED', message: 'sign in' } });
        if (req.url === '/api/v1/auth/github/token')
          return send(200, { ok: true, expiresAt: '2026-12-19T00:00:00Z' });
        const body = JSON.parse(raw) as { dryRun?: boolean };
        const contents = { skills: 1, agents: 0, commands: 0, instructions: 0, hooks: 1, mcpServers: 1 };
        if (body.dryRun)
          return send(200, {
            name: 'demo-pack',
            nameAvailable: true,
            listedAs: null,
            source: 'acme/demo-pack',
            description: 'Relecture de code',
            license: null,
            tools: ['claude'],
            nativePlugin: false,
            latestVersion: '1.0.0',
            versions: [],
            scanBlocked: false,
            findings: [],
            contents: {
              skills: ['review'],
              agents: [],
              commands: [],
              instructions: [],
              hooks: ['notify'],
              mcpServers: ['tracker'],
            },
            skipped: [],
          });
        published.push(body);
        return send(201, {
          package: {
            name: 'demo-pack',
            source: 'acme/demo-pack',
            description: 'Relecture de code',
            license: null,
            tools: ['claude'],
            latestVersion: '1.0.0',
            status: 'published',
            scan: 'clean',
            contents,
            webUrl: 'https://agenteca.example/packages/3',
          },
          versions: ['1.0.0'],
          skipped: [],
        });
      });
    });
    await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    try {
      const project = await tmp('agenteca-mcp-publish-');
      const home = await tmp('agenteca-mcp-publish-home-');
      const env: NodeJS.ProcessEnv = {
        PATH: process.env.PATH,
        AHUB_HOME: home,
        AHUB_CACHE_DIR: path.join(home, 'cache'),
        AHUB_DEFAULT_REGISTRY: url,
      };
      const server = createServer({ client: defaultClientOptions(env), projectDir: project });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'test', version: '0.0.0' });
      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
      const call = async (args: Record<string, unknown>) =>
        (await client.callTool({ name: 'package_publish', arguments: args })) as {
          content: Array<{ text: string }>;
          isError?: boolean;
        };

      const anonymous = await call({ source: 'acme/demo-pack' });
      expect(anonymous.isError).toBe(true);
      expect(anonymous.content[0]!.text).toContain('ahub login');

      await writeTree(path.join(home, '.config', 'ahub'), {
        'credentials.json': JSON.stringify({
          registries: { [url]: { token: 'agk_test', githubToken: 'gho_test', login: 'alice', savedAt: 'x' } },
        }),
      });
      const preview = await call({ source: 'acme/demo-pack' });
      expect(preview.isError).toBeFalsy();
      expect(preview.content[0]!.text).toMatch(/^PREVIEW — nothing was published/);
      expect(preview.content[0]!.text).toContain('1 skills, 1 hooks, 1 mcpServers');
      expect(published).toEqual([]);
      const done = await call({ source: 'acme/demo-pack', confirm: true });
      expect(done.content[0]!.text).toContain('https://agenteca.example/packages/3');
      expect(published).toHaveLength(1);
    } finally {
      await new Promise((r) => http.close(r));
    }
  });
});
