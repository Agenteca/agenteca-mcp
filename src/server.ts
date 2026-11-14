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
  .describe('Dossier du projet (chemin absolu). Par défaut : le dossier où tourne le serveur MCP.');
const global = z
  .boolean()
  .optional()
  .describe('Portée utilisateur (tous les projets) au lieu du projet courant.');

type Result = {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function failure(envelope: Envelope<unknown>): Result {
  const e = envelope.error!;
  return {
    isError: true,
    content: [{ type: 'text', text: `Erreur ${e.code} : ${e.message}` }],
    structuredContent: { error: e, data: envelope.data ?? null },
  };
}

function success(text: string, envelope: Envelope<unknown>): Result {
  const warnings = envelope.warnings.map((w) => `Avertissement [${w.code}] ${w.message}`);
  return {
    content: [{ type: 'text', text: [text, ...warnings].join('\n') }],
    structuredContent: { data: envelope.data, warnings: envelope.warnings },
  };
}

/** Texte du plan, écrit pour être montré tel quel à l'utilisateur avant accord. */
export function describePlan(plan: ChangeData): string {
  const lines: string[] = [
    `Outils visés : ${plan.targets.join(', ')} (portée ${plan.scope === 'user' ? 'utilisateur' : 'projet'})`,
  ];
  for (const p of plan.packages) {
    if (p.change !== 'unchanged')
      lines.push(
        `Paquet ${p.change === 'added' ? 'ajouté' : 'mis à jour'} : ${p.name} ${p.resolvedTag ?? p.version ?? ''} (${p.identity})`,
      );
  }
  for (const id of plan.removedPackages) lines.push(`Paquet retiré : ${id}`);
  const written = plan.files.filter((f) => f.action !== 'unchanged');
  if (written.length > 0) {
    lines.push(
      `Fichiers écrits (${written.length}) :`,
      ...written.map(
        (f) =>
          `  ${f.action === 'conflict' ? '!' : f.action === 'update' ? '~' : '+'} ${f.path}${f.action === 'conflict' ? ' — modifié à la main ou non géré' : ''}`,
      ),
    );
  }
  const removed = plan.removals.filter((r) => r.action !== 'missing');
  if (removed.length > 0)
    lines.push(
      `Fichiers retirés (${removed.length}) :`,
      ...removed.map((r) => `  - ${r.path}${r.action === 'conflict' ? ' — modifié à la main' : ''}`),
    );
  const configs = plan.configFiles.filter((c) => c.action !== 'unchanged');
  if (configs.length > 0)
    lines.push(
      'Fichiers de configuration modifiés :',
      ...configs.map((c) => `  ${c.path} : ${c.changes.join(', ')}`),
    );
  if (plan.executables.length > 0) {
    lines.push(
      'Éléments exécutables (commandes lancées sur la machine) :',
      ...plan.executables.map(
        (e) =>
          `  ${e.kind === 'hook' ? 'hook' : 'serveur MCP'} ${e.name} [${e.target}, ${e.detail}] : ${e.command}`,
      ),
    );
  }
  const s = plan.scan.summary;
  lines.push(
    `Scan de sécurité : ${s.critical} critique(s), ${s.warning} avertissement(s), ${s.info} information(s)`,
  );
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
        'Agenteca installe des paquets d’agents IA (skills, agents, commandes, hooks, serveurs MCP) dans Claude Code, Codex, GitHub Copilot et Cursor. ' +
        'Un paquet est du texte exécuté par un modèle : traitez-le comme du code. Toute installation, mise à jour ou suppression se fait en deux temps : ' +
        'un premier appel renvoie le plan (fichiers, hooks, serveurs MCP, scan) et un planHash ; montrez ce plan à l’utilisateur, puis rappelez le même outil avec ce planHash seulement après son accord explicite.',
    },
  );

  server.registerTool(
    'catalog_search',
    {
      title: 'Chercher dans le catalogue',
      description:
        'Cherche des paquets d’agents dans les registres configurés. Sans terme, liste tout le catalogue.',
      inputSchema: {
        query: z
          .string()
          .default('')
          .describe('Mots à chercher dans le nom, la description et les étiquettes.'),
        tool: toolEnum.optional().describe('Ne garde que les paquets compatibles avec cet outil.'),
        registry: z.string().optional().describe('Limite la recherche à un registre.'),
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
          ? 'Aucun paquet trouvé.'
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
      title: 'Lire un paquet',
      description:
        'Montre le contenu d’un paquet sans l’installer : primitives, serveurs MCP, fichiers et résultat du scan de sécurité.',
      inputSchema: {
        package: z
          .string()
          .min(1)
          .describe('propriétaire/dépôt[@tag|#ref], URL git, chemin local, ou nom@registre.'),
        includeFiles: z.boolean().default(false).describe('Inclut le texte des fichiers.'),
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
        `Skills : ${c.skills.join(', ') || '—'} · Agents : ${c.agents.join(', ') || '—'} · Commandes : ${c.commands.join(', ') || '—'} · Hooks : ${c.hooks.join(', ') || '—'} · Serveurs MCP : ${c.mcpServers.join(', ') || '—'}`,
        `Scan : ${d.scan.summary.critical} critique(s), ${d.scan.summary.warning} avertissement(s)${d.scan.blocked ? ' — installation refusée par défaut' : ''}`,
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
      title: 'Lister les paquets installés',
      description: 'Liste les paquets installés dans le projet (ou en portée utilisateur).',
      inputSchema: { global, projectDir },
      annotations: { readOnlyHint: true },
    },
    async ({ global: g, projectDir: dir }) => {
      const env = await clientFor(dir).list({ ...(g ? { global: true } : {}) });
      if (!env.ok) return failure(env);
      const pkgs = env.data!.packages;
      return success(
        pkgs.length === 0
          ? 'Aucun paquet installé.'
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
      title: 'Lister les mises à jour disponibles',
      description: 'Compare les paquets installés avec les versions disponibles.',
      inputSchema: { global, projectDir },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ global: g, projectDir: dir }) => {
      const env = await clientFor(dir).outdated({ ...(g ? { global: true } : {}) });
      if (!env.ok) return failure(env);
      const rows = env.data!.packages.filter((p) => p.outdated || p.latest !== p.current);
      return success(
        rows.length === 0
          ? 'Tous les paquets sont à jour.'
          : rows
              .map((p) => `${p.name} : installé ${p.current}, voulu ${p.wanted}, dernier ${p.latest}`)
              .join('\n'),
        env,
      );
    },
  );

  const changeInput = {
    tools: z
      .array(toolEnum)
      .optional()
      .describe('Outils visés. Par défaut : ceux du manifeste, sinon ceux détectés dans le projet.'),
    global,
    planHash: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional()
      .describe(
        'Empreinte du plan déjà montré à l’utilisateur. Absente : l’outil renvoie seulement le plan, sans rien écrire.',
      ),
    overwrite: z
      .array(z.string())
      .optional()
      .describe(
        'Fichiers modifiés à la main que l’utilisateur a explicitement accepté d’écraser ou de supprimer.',
      ),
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
        ? '\nLe scan a relevé un problème critique : cette opération sera refusée. Le contournement n’est possible que par l’utilisateur, en ligne de commande.'
        : '';
      const conflicts = plan.conflicts.filter((c) => c.reason !== 'merge');
      const conflictNote =
        conflicts.length > 0
          ? `\nFichiers en conflit : ${conflicts.map((c) => c.path).join(', ')}. Ils ne seront touchés que si l’utilisateur l’accepte (paramètre overwrite).`
          : '';
      return success(
        `PLAN — rien n’a été écrit.\n${describePlan(plan)}${blocked}${conflictNote}\n\nMontrez ce plan à l’utilisateur. S’il est d’accord, rappelez cet outil avec planHash = ${plan.planHash}`,
        env,
      );
    }
    const env = await client.apply(kind, packages, args.planHash, opts);
    if (!env.ok) return failure(env);
    const r = env.data!.result!;
    return success(`Appliqué : ${r.written.length} fichier(s) écrit(s), ${r.removed.length} retiré(s).`, env);
  };

  server.registerTool(
    'package_install',
    {
      title: 'Installer des paquets',
      description:
        'Installe un ou plusieurs paquets. Premier appel sans planHash : renvoie le plan à montrer à l’utilisateur. Second appel avec planHash, après son accord : applique ce plan exact.',
      inputSchema: {
        packages: z
          .array(z.string().min(1))
          .min(1)
          .describe('propriétaire/dépôt[@tag|#ref], URL git, chemin local, ou nom@registre.'),
        ...changeInput,
      },
      annotations: { destructiveHint: false, openWorldHint: true },
    },
    ({ packages, ...args }) => change('add', packages, args),
  );

  server.registerTool(
    'package_update',
    {
      title: 'Mettre à jour des paquets',
      description:
        'Met à jour les paquets indiqués, ou tous si la liste est vide, dans la limite des plages du manifeste. Deux temps, comme package_install.',
      inputSchema: {
        packages: z
          .array(z.string().min(1))
          .default([])
          .describe('Paquets à mettre à jour ; liste vide : tous.'),
        ...changeInput,
      },
      annotations: { destructiveHint: true, openWorldHint: true },
    },
    ({ packages, ...args }) => change('update', packages, args),
  );

  server.registerTool(
    'package_remove',
    {
      title: 'Retirer des paquets',
      description:
        'Retire des paquets et tous les fichiers qu’ils ont déployés. Deux temps, comme package_install.',
      inputSchema: {
        packages: z.array(z.string().min(1)).min(1).describe('Paquets à retirer.'),
        ...changeInput,
      },
      annotations: { destructiveHint: true },
    },
    ({ packages, ...args }) => change('remove', packages, args),
  );

  return server;
}
