import {
  AhubClient,
  type AhubClientOptions,
  type ChangeData,
  type Envelope,
  type Tool,
} from '@agenteca/cli/client';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createRequire } from 'node:module';
import path from 'node:path';
import { z } from 'zod';

export const SERVER_NAME = 'agenteca';
export const SERVER_VERSION = '0.1.0';

export interface ServerOptions {
  /** Options du client `ahub`. Par défaut : la CLI embarquée comme dépendance, ou `AHUB_BIN`. */
  client?: AhubClientOptions;
  /** Dossier du projet par défaut (sinon `AHUB_PROJECT_DIR`, sinon le dossier courant). */
  projectDir?: string;
}

/** Localise la CLI : `AHUB_BIN` s'il est défini, sinon le binaire de la dépendance @agenteca/cli. */
export function defaultClientOptions(env: NodeJS.ProcessEnv = process.env): AhubClientOptions {
  if (env.AHUB_BIN) return { bin: env.AHUB_BIN, env };
  const require = createRequire(import.meta.url);
  const client = require.resolve('@agenteca/cli');
  return { bin: process.execPath, binArgs: [path.join(path.dirname(client), 'bin.js')], env };
}

const toolEnum = z.enum(['claude', 'codex', 'copilot', 'cursor']);
const projectDir = z
  .string()
  .optional()
  .describe('Project folder (absolute path). Default: the folder the MCP server runs in.');
const global = z.boolean().optional().describe('User scope (every project) instead of the current project.');

type Result = {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function failure(envelope: Envelope<unknown>): Result {
  const e = envelope.error!;
  return {
    isError: true,
    content: [{ type: 'text', text: `Error ${e.code}: ${e.message}` }],
    structuredContent: { error: e, data: envelope.data ?? null },
  };
}

function success(text: string, envelope: Envelope<unknown>): Result {
  const warnings = envelope.warnings.map((w) => `Warning [${w.code}] ${w.message}`);
  return {
    content: [{ type: 'text', text: [text, ...warnings].join('\n') }],
    structuredContent: { data: envelope.data, warnings: envelope.warnings },
  };
}

/** Texte du plan, écrit pour être montré tel quel à l'utilisateur avant accord. */
export function describePlan(plan: ChangeData): string {
  const lines: string[] = [
    `Target tools: ${plan.targets.join(', ')} (scope: ${plan.scope === 'user' ? 'user' : 'project'})`,
  ];
  for (const p of plan.packages) {
    if (p.change !== 'unchanged')
      lines.push(
        `Package ${p.change === 'added' ? 'added' : 'updated'}: ${p.name} ${p.resolvedTag ?? p.version ?? ''} (${p.identity})`,
      );
  }
  for (const id of plan.removedPackages) lines.push(`Package removed: ${id}`);
  const written = plan.files.filter((f) => f.action !== 'unchanged');
  if (written.length > 0) {
    lines.push(
      `Files written (${written.length}):`,
      ...written.map(
        (f) =>
          `  ${f.action === 'conflict' ? '!' : f.action === 'update' ? '~' : '+'} ${f.path}${f.action === 'conflict' ? ' — edited by hand or unmanaged' : ''}`,
      ),
    );
  }
  const removed = plan.removals.filter((r) => r.action !== 'missing');
  if (removed.length > 0)
    lines.push(
      `Files removed (${removed.length}):`,
      ...removed.map((r) => `  - ${r.path}${r.action === 'conflict' ? ' — edited by hand' : ''}`),
    );
  const configs = plan.configFiles.filter((c) => c.action !== 'unchanged');
  if (configs.length > 0)
    lines.push(
      'Configuration files modified:',
      ...configs.map((c) => `  ${c.path}: ${c.changes.join(', ')}`),
    );
  if (plan.executables.length > 0) {
    lines.push(
      'Executable items (commands run on the machine):',
      ...plan.executables.map(
        (e) =>
          `  ${e.kind === 'hook' ? 'hook' : 'MCP server'} ${e.name} [${e.target}, ${e.detail}]: ${e.command}`,
      ),
    );
  }
  const s = plan.scan.summary;
  lines.push(`Security scan: ${s.critical} critical, ${s.warning} warning(s), ${s.info} informational`);
  for (const f of plan.scan.findings)
    lines.push(`  [${f.severity}] ${f.ruleId} ${f.path}:${f.line} — ${f.message}`);
  return lines.join('\n');
}

/**
 * Construit le serveur MCP. Toute la logique reste dans la CLI : chaque outil
 * appelle `ahub --json` et relaie son enveloppe.
 */
export function createServer(options: ServerOptions = {}): McpServer {
  const clientOptions = options.client ?? defaultClientOptions();
  const defaultDir = options.projectDir ?? process.env.AHUB_PROJECT_DIR ?? process.cwd();
  const clientFor = (dir: string | undefined): AhubClient =>
    new AhubClient({ ...clientOptions, cwd: dir ?? defaultDir });

  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        'Agenteca installs AI agent packages (skills, agents, commands, hooks, MCP servers) into Claude Code, Codex, GitHub Copilot and Cursor. ' +
        'A package is text executed by a model: treat it as code. Every installation, update or removal takes two steps: ' +
        'a first call returns the plan (files, hooks, MCP servers, scan) and a planHash; show that plan to the user, then call the same tool again with that planHash only after their explicit agreement.',
    },
  );

  server.registerTool(
    'catalog_search',
    {
      title: 'Search the catalog',
      description:
        'Searches the configured registries for agent packages. With no term, lists the whole catalog.',
      inputSchema: {
        query: z
          .string()
          .default('')
          .describe('Words to look for in the name, the description and the tags.'),
        tool: toolEnum.optional().describe('Keep only the packages compatible with this tool.'),
        registry: z.string().optional().describe('Limit the search to one registry.'),
        projectDir,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ query, tool, registry, projectDir: dir }) => {
      const env = await clientFor(dir).search(query, {
        ...(tool ? { tool } : {}),
        ...(registry ? { registry } : {}),
      });
      if (!env.ok) return failure(env);
      const results = env.data!.results;
      const text =
        results.length === 0
          ? 'No package found.'
          : results
              .map(
                (r) =>
                  `${r.name}@${r.registry}${r.version ? ` ${r.version}` : ''} — ${r.description ?? 'pas de description'}${r.tools?.length ? ` [${r.tools.join(', ')}]` : ''}`,
              )
              .join('\n');
      return success(text, env);
    },
  );

  server.registerTool(
    'package_info',
    {
      title: 'Read a package',
      description:
        'Shows the content of a package without installing it: primitives, MCP servers, files and the result of the security scan.',
      inputSchema: {
        package: z.string().min(1).describe('owner/repo[@tag|#ref], git URL, local path, or name@registry.'),
        includeFiles: z.boolean().default(false).describe('Include the text of the files.'),
        projectDir,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ package: pkg, includeFiles, projectDir: dir }) => {
      const env = await clientFor(dir).info(pkg, { files: includeFiles });
      if (!env.ok) return failure(env);
      const d = env.data!;
      const c = d.contents;
      const lines = [
        `${d.name}${d.version ? ` ${d.version}` : ''} (${d.identity})`,
        d.description ?? '',
        `Skills: ${c.skills.join(', ') || '—'} · Agents: ${c.agents.join(', ') || '—'} · Commands: ${c.commands.join(', ') || '—'} · Hooks: ${c.hooks.join(', ') || '—'} · MCP servers: ${c.mcpServers.join(', ') || '—'}`,
        `Scan: ${d.scan.summary.critical} critical, ${d.scan.summary.warning} warning(s)${d.scan.blocked ? ' — installation refused by default' : ''}`,
        ...d.files.map((f) =>
          f.text !== undefined ? `--- ${f.path}\n${f.text}` : `--- ${f.path} (${f.size} octets)`,
        ),
      ];
      return success(lines.filter(Boolean).join('\n'), env);
    },
  );

  server.registerTool(
    'list_installed',
    {
      title: 'List installed packages',
      description: 'Lists the packages installed in the project (or in the user scope).',
      inputSchema: { global, projectDir },
      annotations: { readOnlyHint: true },
    },
    async ({ global: g, projectDir: dir }) => {
      const env = await clientFor(dir).list({ ...(g ? { global: true } : {}) });
      if (!env.ok) return failure(env);
      const pkgs = env.data!.packages;
      return success(
        pkgs.length === 0
          ? 'No package installed.'
          : pkgs
              .map(
                (p) =>
                  `${p.name} ${p.resolvedTag ?? p.version ?? ''} [${p.targets.join(', ')}] — ${p.identity}`,
              )
              .join('\n'),
        env,
      );
    },
  );

  server.registerTool(
    'list_outdated',
    {
      title: 'List available updates',
      description: 'Compares the installed packages with the available versions.',
      inputSchema: { global, projectDir },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ global: g, projectDir: dir }) => {
      const env = await clientFor(dir).outdated({ ...(g ? { global: true } : {}) });
      if (!env.ok) return failure(env);
      const rows = env.data!.packages.filter((p) => p.outdated || p.latest !== p.current);
      return success(
        rows.length === 0
          ? 'All packages are up to date.'
          : rows
              .map((p) => `${p.name}: installed ${p.current}, wanted ${p.wanted}, latest ${p.latest}`)
              .join('\n'),
        env,
      );
    },
  );

  const changeInput = {
    tools: z
      .array(toolEnum)
      .optional()
      .describe('Target tools. Default: those of the manifest, otherwise those detected in the project.'),
    global,
    planHash: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional()
      .describe(
        'Hash of the plan already shown to the user. Absent: the tool only returns the plan and writes nothing.',
      ),
    overwrite: z
      .array(z.string())
      .optional()
      .describe('Files edited by hand that the user explicitly agreed to overwrite or delete.'),
    projectDir,
  };

  /** Deux temps : sans planHash, le plan ; avec, l'application de ce plan exact. Le scan ne peut pas être contourné d'ici. */
  const change = async (
    kind: 'add' | 'update' | 'remove',
    packages: string[],
    args: {
      tools?: Tool[] | undefined;
      global?: boolean | undefined;
      planHash?: string | undefined;
      overwrite?: string[] | undefined;
      projectDir?: string | undefined;
    },
  ): Promise<Result> => {
    const client = clientFor(args.projectDir);
    const opts = {
      ...(args.tools ? { tools: args.tools } : {}),
      ...(args.global ? { global: true } : {}),
      ...(args.overwrite ? { overwrite: args.overwrite } : {}),
    };
    if (!args.planHash) {
      const env = await client.plan(kind, packages, opts);
      if (!env.ok) return failure(env);
      const plan = env.data!;
      const blocked = plan.scan.blocked
        ? '\nThe scan found a critical problem: this operation will be refused. Only the user can override it, from the command line.'
        : '';
      const conflicts = plan.conflicts.filter((c) => c.reason !== 'merge');
      const conflictNote =
        conflicts.length > 0
          ? `\nConflicting files: ${conflicts.map((c) => c.path).join(', ')}. They are only touched if the user agrees (overwrite parameter).`
          : '';
      return success(
        `PLAN — nothing was written.\n${describePlan(plan)}${blocked}${conflictNote}\n\nShow this plan to the user. If they agree, call this tool again with planHash = ${plan.planHash}`,
        env,
      );
    }
    const env = await client.apply(kind, packages, args.planHash, opts);
    if (!env.ok) return failure(env);
    const r = env.data!.result!;
    return success(`Applied: ${r.written.length} file(s) written, ${r.removed.length} removed.`, env);
  };

  server.registerTool(
    'package_install',
    {
      title: 'Install packages',
      description:
        'Installs one or more packages. First call without planHash: returns the plan to show to the user. Second call with planHash, after their agreement: applies that exact plan.',
      inputSchema: {
        packages: z
          .array(z.string().min(1))
          .min(1)
          .describe('owner/repo[@tag|#ref], git URL, local path, or name@registry.'),
        ...changeInput,
      },
      annotations: { destructiveHint: false, openWorldHint: true },
    },
    ({ packages, ...args }) => change('add', packages, args),
  );

  server.registerTool(
    'package_update',
    {
      title: 'Update packages',
      description:
        'Updates the named packages, or all of them when the list is empty, within the ranges of the manifest. Two steps, like package_install.',
      inputSchema: {
        packages: z.array(z.string().min(1)).default([]).describe('Packages to update; empty list: all.'),
        ...changeInput,
      },
      annotations: { destructiveHint: true, openWorldHint: true },
    },
    ({ packages, ...args }) => change('update', packages, args),
  );

  server.registerTool(
    'package_remove',
    {
      title: 'Remove packages',
      description: 'Removes packages and every file they deployed. Two steps, like package_install.',
      inputSchema: {
        packages: z.array(z.string().min(1)).min(1).describe('Packages to remove.'),
        ...changeInput,
      },
      annotations: { destructiveHint: true },
    },
    ({ packages, ...args }) => change('remove', packages, args),
  );

  return server;
}
