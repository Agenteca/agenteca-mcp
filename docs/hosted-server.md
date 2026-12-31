# The hosted Agenteca server

`https://agenteca.org/mcp` is a public, read-only MCP server over the [Agenteca catalog](https://agenteca.org): skills, agents, commands, hooks and MCP servers for Claude Code, Codex, GitHub Copilot, Cursor and 12 other assistants. Connect it to your assistant to look for an extension, and to read what it contains before you install it.

- Transport: Streamable HTTP.
- Sign-in: none. No account, no key.
- It installs nothing and changes nothing. Installing is done by you, on your computer.

This is not the local server of this repository (`@agenteca/mcp`), which also installs, updates and removes packages.

## Connect it

**Claude** (web and desktop): add it from the [connector directory](https://claude.ai/directory/agenteca), or add a custom connector with the address `https://agenteca.org/mcp` in the connector settings.

**Claude Code**:

```bash
claude mcp add --transport http agenteca https://agenteca.org/mcp
```

**Codex**:

```bash
codex mcp add agenteca --url https://agenteca.org/mcp
```

**ChatGPT** Business, Enterprise or Edu, on the web: in Plugins, choose +, then “Add custom MCP server”, with the address `https://agenteca.org/mcp` and “No authentication”.

**Cursor**, in `~/.cursor/mcp.json`:

```json
{ "mcpServers": { "agenteca": { "url": "https://agenteca.org/mcp" } } }
```

**VS Code** (Copilot), in `.mcp.json` at the root of the project:

```json
{ "mcpServers": { "agenteca": { "type": "http", "url": "https://agenteca.org/mcp", "tools": ["*"] } } }
```

**Any other client that supports remote MCP servers**: give it the address `https://agenteca.org/mcp`, with no authentication.

## Tools

Every tool is read-only (`readOnlyHint: true`).

| Tool             | What it does                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `catalog_search` | Searches the catalog by words, by use or by assistant. 10 results by default, 50 at most                                 |
| `package_info`   | Reads one package: its skills, agents, commands, hooks and MCP servers, its files, its license, the result of the scan   |
| `catalog_uses`   | Lists the uses of the catalog (documents, design, finance…) and how many packages each has                               |
| `catalog_packs`  | Shows the ready-made packs, one per profession, or the extensions of one pack. Interactive view in clients with MCP Apps |

The titles and descriptions of the packs exist in English, French, Spanish, Chinese and Hindi.

## Try it

- “Is there an Agenteca extension that fills in PDF forms?”
- “What does the canvas-design package of Agenteca contain, and under which license?”
- “Show me the Agenteca pack for marketing.”
- “Which Agenteca extensions would help me run a small business?”

## Installing what you found

Each answer gives the page of the package on agenteca.org and the command that installs it, `ahub add <name>@agenteca`. [`ahub`](https://github.com/Agenteca/agenteca-cli#install) shows every file, hook and MCP server first, and writes nothing before you agree. The [Agenteca app and the editor extensions](https://agenteca.org/download) do the same without a terminal.

The packages are written by their authors, most of them outside Agenteca. Each one is scanned for known traps, and the result is part of the answer; a scan does not prove that a package is safe. Read a package before you install it.

## Your data

The server receives the words your assistant searches for and the names of the packages it reads. It answers and records nothing: no log of searches, no profile. It never receives your conversation. Details: [privacy policy](https://agenteca.org/privacy).

## Troubleshooting

| What you see                                       | What to do                                                                                                                   |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| A web page when you open the address in a browser  | Expected: the address is for an MCP client, and a browser gets this explanation. Add it to your assistant as described above |
| The client asks for a sign-in                      | The server has none. Choose “no authentication” and remove any key or header you added                                       |
| `No package "…" in the catalog`                    | The name must be exact: search first, then ask for the name that the search gives                                            |
| `No package found.`                                | Use fewer words, or ask for the list of uses. You can also search on [agenteca.org](https://agenteca.org)                    |
| `TOO_MANY_REQUESTS`                                | Too many requests came from your network at once. The message says how many seconds to wait                                  |
| “The catalog could not be read; try again later.”  | The catalog is unavailable for a moment. If it lasts, write to us                                                            |
| The packs appear as text, with no interactive view | Your client does not support MCP Apps. The text holds the same information                                                   |

## Contact

- Help: <agenteca@proton.me> or [an issue](https://github.com/Agenteca/agenteca-mcp/issues).
- A vulnerability: see the [security policy](../SECURITY.md), never a public issue.
- A package that should not be in the catalog: the report link on its page.

The code of the server is open source (AGPL-3.0): [agenteca-server](https://github.com/Agenteca/agenteca-server).
