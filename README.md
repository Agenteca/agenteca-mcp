# @agenteca/mcp

Local MCP server of Agenteca. It gives any MCP-compatible tool (Claude Code, Codex, Copilot, Cursor…) ten tools to search, read, install, check, update and remove agent packages, and to publish one to the catalog.

It contains no installation logic: each tool calls the `ahub --json` CLI and relays its answer. The `agenteca-claude-code`, `agenteca-codex` and `agenteca-copilot` plugins only declare this server.

> Status: 0.19.2. The official catalog, [agenteca.org](https://agenteca.org), is searched with no setup.

[![Agenteca/agenteca-mcp MCP server](https://glama.ai/mcp/servers/Agenteca/agenteca-mcp/badges/score.svg)](https://glama.ai/mcp/servers/Agenteca/agenteca-mcp)

## Try it before installing

The server is listed on [Glama](https://glama.ai/mcp/servers/Agenteca/agenteca-mcp). There you can browse its tools, check its quality score, and test it online with the [MCP Inspector](https://glama.ai/mcp/inspector).

To search the catalog from a chat without installing anything, connect your client to the hosted, read-only server: `https://agenteca.org/mcp` (Streamable HTTP, no sign-in). [How to connect it, its tools and troubleshooting](docs/hosted-server.md).

## Configuration

stdio transport. It needs Node.js 22 or later, and Git to install packages. In Claude Code:

```bash
claude mcp add agenteca -- npx -y @agenteca/mcp
```

For a client that reads a `.mcp.json` file:

```json
{
  "mcpServers": {
    "agenteca": { "command": "npx", "args": ["-y", "@agenteca/mcp"] }
  }
}
```

| Variable           | Purpose                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `AHUB_BIN`         | Path of an `ahub` binary to use. By default, the CLI installed as a dependency of this package.                                       |
| `AHUB_PROJECT_DIR` | Project folder. By default, the folder the server is started in.                                                                      |
| `AHUB_LANG`        | Language of the messages relayed from `ahub` (`en`, `fr`, `es`, `zh`, `hi`); otherwise `LC_ALL`, `LC_MESSAGES`, `LANG`, then English. |

Tool titles, descriptions and instructions are in English: they are read by models, which answer the user in the user's own language.

## Tools

| Tool              | Purpose                                                                                                                  | Writes to disk                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| `catalog_browse`  | Opens the catalog for the user to browse (interactive view where the host supports it, see below)                        | No                                       |
| `catalog_search`  | Searches the official catalog, the private spaces of the user and the registries they added                              | No                                       |
| `package_info`    | Shows the content of a package and the result of the scan                                                                | No                                       |
| `list_installed`  | Installed packages                                                                                                       | No                                       |
| `audit_installed` | Looks again at what is installed: known traps, files changed or missing, packages withdrawn by the catalog               | No                                       |
| `list_outdated`   | Available updates                                                                                                        | No                                       |
| `package_install` | Installs                                                                                                                 | In two steps                             |
| `package_update`  | Updates                                                                                                                  | In two steps                             |
| `package_remove`  | Removes                                                                                                                  | In two steps                             |
| `package_publish` | Adds a repository the user maintains to the Agenteca catalog, or reads it again (needs `ahub login` once, in a terminal) | No (writes to the catalog, in two steps) |

## Two steps, because a model is at the controls

An agent package is text executed by a model; here, on top of that, a model asks for the installation. The three tools that write therefore work in two calls:

1. **Without `planHash`**: nothing is written. The answer describes the files, hooks, MCP servers and the result of the scan, and gives a `planHash`.
2. **With that `planHash`**: the CLI applies that exact plan. If the repository changed in between, it refuses (`PLAN_CHANGED`).

Safeguards:

- **The scan cannot be overridden from here.** The CLI's `--allow-unsafe` option is not exposed: a package with critical content can only be installed by the user, from the command line.
- **Files edited by hand**: refused by default; the `overwrite` parameter names, one by one, those the user agrees to lose.
- **Registries are not configured through MCP** (`ahub registry add` stays an action of the user).
- **Signing in is not done through MCP**: `npx -y @agenteca/cli login` shows a code to enter on GitHub, in a terminal, by the user (with `--work` for the Google or Microsoft account that their company gives them, or with the address of the site of their company at the end, if it has its own) (or Settings, then Sign in, in the Agenteca app). `package_publish` previews first and publishes only with `confirm = true`, after the user's agreement.

A limit to know: nothing technically forces the model to show the plan before calling the tool again with the `planHash`. The server's instructions ask it to, and the calling tool usually asks for the user's approval on every call, but it is that approval, on the client side, that counts.

## Private spaces

When the user is signed in with an account that is in a private space, the tools find and install the extensions this space shows them, with the rights they have at that moment. If the space limits what comes from the public catalog, the search lists only what it accepts, an installation of anything else is refused (`NOT_ACCEPTED`), and the answer tells the model not to work around it.

## The catalog in the conversation (MCP Apps)

In hosts that support the MCP Apps extension (`io.modelcontextprotocol/ui`, protocol 2026-01-26; among them Claude on the web and desktop, ChatGPT, GitHub Copilot in VS Code and Cursor, according to the extension's documentation), `catalog_browse`, `package_info` and the three tools that write are shown with an interactive view of the catalog, in the look of the catalog site: search and filters by tool, cards, the content of a package, then the plan of an installation.

- The view is the resource `ui://agenteca/catalog.html` (`text/html;profile=mcp-app`), a single file with no external resource and no network access: it only calls the tools of this server, through the host.
- A plan the **user** asks for from the view gets an "Apply this plan" button: clicking it is the user's agreement, and the view sends that exact `planHash`. A plan opened **by the model** is only shown: applying it stays with the model, after the user's answer.
- Every text from a package is written as text, never as HTML. The view follows the theme and the language of the host (English, French, Spanish, Chinese, Hindi).
- Hosts without the extension ignore the view and show the text of the tools, as before.

Checked by the tests: the declaration of the resource and of the links, and the view in a simulated host (handshake, catalog, plan then application, plan opened by the model, link to the catalog site). Not checked: inside a real host.

## SDK and protocol

Built with `@modelcontextprotocol/sdk` 1.x. SDK 2.x (stateless specification of 28 July 2026) was not chosen: its compatibility with the assistants it serves has not been checked. The 1.x branch is only maintained until early 2027: the migration has to be planned.

Checked by the tests: an SDK MCP client, in memory and through the binary over stdio. Not checked: actual use inside Claude Code, Codex, Copilot and Cursor.

`server.json` describes the server on the official MCP registry, as `io.github.Agenteca/agenteca-mcp`. `hosted/server.json` describes the [hosted, read-only server](docs/hosted-server.md), as `io.github.Agenteca/agenteca`. Each release publishes both there (`.github/workflows/registry.yml`).

## Development

```bash
npm test
```

## License

Apache-2.0.
