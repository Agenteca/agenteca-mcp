# @agenteca/mcp

Serveur MCP local d'Agenteca. Il donne à n'importe quel outil compatible MCP (Claude Code, Codex, Copilot, Cursor…) sept outils pour chercher, lire, installer, mettre à jour et retirer des paquets d'agents.

Il ne contient aucune logique d'installation : chaque outil appelle la CLI `ahub --json` et relaie sa réponse. Les plugins `agenteca-claude-code`, `agenteca-codex` et `agenteca-copilot` ne font que déclarer ce serveur.

> État : 0.1.0, non publié sur npm. La commande `npx` ci-dessous ne fonctionnera qu'après publication.

## Configuration

Transport stdio. Exemple pour un fichier `.mcp.json` :

```json
{
  "mcpServers": {
    "agenteca": { "command": "npx", "args": ["-y", "@agenteca/mcp"] }
  }
}
```

| Variable | Rôle |
|---|---|
| `AHUB_BIN` | Chemin d'un binaire `ahub` à utiliser. Par défaut, la CLI installée comme dépendance de ce paquet. |
| `AHUB_PROJECT_DIR` | Dossier du projet. Par défaut, le dossier où le serveur est lancé. |

## Outils

| Outil | Rôle | Écrit sur le disque |
|---|---|---|
| `catalog_search` | Cherche dans les registres configurés | Non |
| `package_info` | Montre le contenu d'un paquet et le résultat du scan | Non |
| `list_installed` | Paquets installés | Non |
| `list_outdated` | Mises à jour disponibles | Non |
| `package_install` | Installe | En deux temps |
| `package_update` | Met à jour | En deux temps |
| `package_remove` | Retire | En deux temps |

## Deux temps, parce qu'un modèle tient la commande

Un paquet d'agents est du texte exécuté par un modèle ; ici, c'est en plus un modèle qui demande l'installation. Les trois outils qui écrivent fonctionnent donc en deux appels :

1. **Sans `planHash`** : rien n'est écrit. La réponse décrit les fichiers, les hooks, les serveurs MCP et le résultat du scan, et donne un `planHash`.
2. **Avec ce `planHash`** : la CLI applique ce plan exact. Si le dépôt a changé entre-temps, elle refuse (`PLAN_CHANGED`).

Garde-fous :

- **Le scan ne se contourne pas d'ici.** L'option `--allow-unsafe` de la CLI n'est pas exposée : un paquet au contenu critique ne peut être installé que par l'utilisateur lui-même, en ligne de commande.
- **Fichiers modifiés à la main** : refusés par défaut ; le paramètre `overwrite` nomme un par un ceux que l'utilisateur accepte de perdre.
- **Les registres ne se configurent pas par MCP** (`ahub registry add` reste une action de l'utilisateur).

Limite à connaître : rien n'oblige techniquement le modèle à montrer le plan avant de rappeler l'outil avec le `planHash`. Les consignes du serveur le lui demandent, et l'outil appelant demande en général l'approbation de l'utilisateur à chaque appel, mais c'est cette approbation, côté client, qui fait foi.

## SDK et protocole

Construit avec `@modelcontextprotocol/sdk` 1.x. Le SDK 2.x (spécification du 28 juillet 2026, sans état) n'a pas été retenu : sa compatibilité avec les clients des quatre outils n'a pas été vérifiée. La branche 1.x n'est maintenue que jusqu'au début de 2027 : la migration est à prévoir.

Vérifié par les tests : un client MCP du SDK, en mémoire et par le binaire en stdio. Non vérifié : le branchement réel dans Claude Code, Codex, Copilot et Cursor.

`server.json` prépare la publication sur le registre MCP officiel ; rien n'y est publié.

## Développement

```bash
npm test
```

## Licence

Apache-2.0.
