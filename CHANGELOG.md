# Changelog

This project follows [Semantic Versioning](https://semver.org/) and the
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format.

## [Unreleased]

## [0.20.2] - 2027-01-02

### Changed

- Uses `ahub` 0.20.2: the skills of a repository that arranges them otherwise are found, a marketplace of one folder
  is installed as that folder, and one of several extensions is refused with their addresses.

## [0.20.1] - 2027-01-01

### Changed

- Uses `ahub` 0.20.1.

## [0.20.0] - 2027-01-01

### Changed

- Uses `ahub` 0.20.0.

## [0.19.3] - 2027-01-01

### Changed

- The description and the keywords on npm name what is installed: skills, subagents, commands, hooks and MCP servers.

### Fixed

- With `ahub` 0.19.3: a catalog that is down is said so within 15 seconds, no longer as a search without result.

## [0.19.2] - 2027-01-01

### Fixed

- With `ahub` 0.19.2: removing a package removes its MCP servers whatever their name, and a hostile address no longer holds up the server.

## [0.19.1] - 2027-01-01

### Changed

- With `ahub` 0.19.1: a package that the catalog withdrew is named when you add or update something, and an online service that needs the address of your own server says so. Some services whose address only Claude Code could read (PostHog, for example) now work in the other assistants.

## [0.19.0] - 2027-01-01

### Added

- The tool `audit_installed`: ask your assistant to check your extensions. It looks again at what is installed, with `ahub audit` 0.19.0: known traps, files changed or missing, packages withdrawn by the catalog. It changes nothing.

### Fixed

- Adding, updating or removing one package no longer stops on a file that you edited by hand in another one: that file stays as you left it. Until now, `ahub remove pdf` was refused because of a change in `docx`. A new version that would overwrite your change still asks first, and so does a plain `ahub install`.

## [0.18.0] - 2027-01-01

### Added

- The tool `agent-skills`, with `ahub` 0.18.0: any other assistant that reads the shared folder `.agents/skills` (Windsurf, Kiro, Zed, Cline, Goose, Roo Code…) gets the skills, and the agents and commands turned into skills.

## [0.17.0] - 2027-01-01

### Added

- With `ahub` 0.17.0. The security check blocks what sends your passwords or access keys to the internet, and an order to hide something from you right next to a dangerous one. Until now these only gave warnings. None of the 391 extensions of the public catalog is concerned.

### Fixed

- What was said about an extension when it was installed is no longer said again each time another one is.

## [0.16.1] - 2027-01-01

### Fixed

- With `ahub` 0.16.1. GitHub Copilot: the MCP servers of a project are written to `.mcp.json`, no longer to `.github/mcp.json`, which Copilot ignores as soon as the project has a `.mcp.json`, the file of Claude Code: they were installed and never seen. The next `ahub install` or `ahub update` of a project moves them.

### Added

- The hosted, read-only server of agenteca.org has its own entry on the official MCP registry, `io.github.Agenteca/agenteca`.

## [0.16.0] - 2026-12-31

### Added

- Once an extension of the catalog is installed, the answer gives an example of what you can now ask, in your language.

## [0.15.1] - 2026-12-31

### Security

- An automation (hook) of an extension that is written in two parts, a program and its arguments, is no longer installed without its arguments (`ahub` 0.15.1): `bash` alone runs what the assistant sends it, your words included. In the catalog, `mercadopago` and `stripe` were concerned. The next update of a project takes these automations out.

## [0.15.0] - 2026-12-31

### Changed

- With `ahub` 0.15.0: the plan says in plain words what will not be installed, such as the hooks that start a script of the package. The workflows of a plugin are installed for Claude Code, and its texts call its own skills, agents and commands by the name that they have once installed.

## [0.14.1] - 2026-12-30

### Changed

- When git is not installed, the answer says so, where to get it, and that the assistant has to be restarted.

## [0.14.0] - 2026-12-29

### Changed

- An error also passes on the notices of `ahub`, such as the one about what it counts, which it says once.

## [0.13.0] - 2026-12-29

### Added

- When a sign-in is needed, the advice also says how to do it with the Google or Microsoft account that a company gives.

## [0.12.0] - 2026-12-28

### Added

- The local server finds the extensions of the site that a company has for itself, once the user is signed in there with `ahub login <address>`, and says so when a sign-in is needed.

## [0.11.0] - 2026-12-28

### Added

- Private spaces of companies: the search, the pages and the installation include the extensions that a space shows to the user, and follow what it lets them install from the public catalog, in the text of the tools and in the interactive view.

### Fixed

- The plan of a removal gives the name of the package, not only its address.

## [0.10.1] - 2026-12-27

### Fixed

- Two packages with a skill, a command or an agent of the same name install together: the second one gets another name (`setup` becomes `kit-setup`), and the plan says so (`ahub` 0.10.2).

## [0.10.0] - 2026-12-26

### Added

- The search and the pages of packages include the private catalogs of the Agenteca servers you signed in to with `ahub login --registry <name>` (`ahub` 0.10.0).

### Fixed

- Private repositories install with the sign-ins that git has saved on the computer, on GitLab (subgroups included), Azure DevOps and Bitbucket too.

## [0.9.0] - 2026-12-26

### Changed

- A pack is installed without the online services its extensions would connect by themselves; the plan names what is left out (`ahub` 0.9.0).

### Fixed

- A skill without a name in its `SKILL.md` gets the name of its folder, instead of being refused.

## [0.8.5] - 2026-12-26

### Fixed

- A plan no longer lists the programs and online services of the packages already installed: it says how many there are. Adding a package to a project that had others showed theirs as if it brought them.

## [0.8.4] - 2026-12-26

### Fixed

- The files that a skill, an agent or a command names outside its folder are installed with it, in `.agents/shared/` (`ahub` 0.8.5).

## [0.8.3] - 2026-12-26

### Changed

- Uses `ahub` 0.8.4: a project where the `apm` tool of Microsoft (1.0) has run works again, the license of a skill is installed next to it, and MCP servers without an address are left out.

## [0.8.2] - 2026-12-25

### Changed

- The first installation from a large repository downloads what the package needs only: seconds instead of a minute for the largest ones.

### Fixed

- Removing a package takes away the `opencode.json` created for it.

## [0.8.1] - 2026-12-24

### Fixed

- The plan of an installation, an update or a removal names the tools it is for, not every tool of the project.

## [0.8.0] - 2026-12-24

### Changed

- ahub 0.8.0: the security check speaks in plain words, and what each finding means for the user is in its message.

### Security

- zod 4: earlier versions can exhaust the memory while they check a large list. The tools and their parameters are the same.

## [0.7.1] - 2026-12-23

### Changed

- The interactive catalog looks like the app again: descriptions hold in three lines (the page of a package keeps the whole text), the button is next to the numbers, and the logo is the current one.

### Fixed

- The interactive catalog offers the 16 tools as filters, no longer 5, and says "All 16 tools" when a package works with each of them.
- The name of a branch ("main") is no longer shown as the version of a package, in the interactive catalog and in the text of a search.
- A plan whose security check has warnings is no longer framed in green.

## [0.7.0] - 2026-12-23

### Added

- The results of a search, the page of a package and the interactive catalog show what each package does in a few words, when its catalog says it (`@agenteca/cli` 0.7.0).

### Fixed

- The interactive catalog no longer says that a package with no hook and no MCP server starts no program: its scripts, if it has some, are run by the assistant for a task you give it.

## [0.5.1] - 2026-12-21

### Changed

- The homepage of the package is https://agenteca.org.
- The `tools` parameter of `package_install` and `package_update` says that it concerns the packages named, and that the packages already installed keep their tools (behaviour of `@agenteca/cli` 0.5.1).

## [0.5.0] - 2026-12-20

### Added

- The `tool` and `tools` parameters accept Junie, the coding agent of JetBrains (`junie`), supported by `@agenteca/cli` 0.5.0.

## [0.4.2] - 2026-12-20

### Changed

- Runs `@agenteca/cli` 0.4.2: search and package details give the catalog's descriptions in the language of the assistant when they are translated (`AHUB_LANG`), and `curl … | sh` in documentation is only a warning.

## [0.4.0] - 2026-12-19

### Added

- The `tool` and `tools` parameters accept Antigravity (`antigravity`), CodeBuddy (`codebuddy`), DeepSeek Harness (`deepseek`), Gemini CLI (`gemini`), Kimi Code (`kimi`), Mistral Vibe (`mistral`), Qoder (`qoder`), Qwen Code (`qwen`), TRAE (`trae`) and ZCode (`zcode`), supported by `@agenteca/cli` 0.4.0.

## [0.3.0] - 2026-12-19

### Added

- `package_publish`: adds a repository the user maintains to the Agenteca catalog, or reads it again. A first call previews what would be published (name, version, contents, security scan); a second call with `confirm = true`, after the user's agreement, publishes it. It needs a sign-in the user does once in a terminal with `ahub login`; signing in is not exposed to the model.

### Changed

- Depends on `@agenteca/cli` ^0.3.0.

## [0.2.1] - 2026-12-13

### Fixed

- Registry name `io.github.Agenteca/agenteca-mcp` (`mcpName`, `server.json`): the MCP Registry grants the namespace of the GitHub account with its exact case, and refused `io.github.agenteca/…`.

### Changed

- Runs on `@agenteca/cli` 0.2.3: results by relevance, search by publisher, much faster first reading of large repositories. `server.json` lists OpenCode among the tools.

## [0.2.0] - 2026-12-13

### Added

- OpenCode among the tools (`opencode` in `tool`), with its colour in the catalog view.
- `catalog_browse`, and an interactive view of the catalog shown in the conversation by hosts that support MCP Apps (`ui://agenteca/catalog.html`): search, filters by tool, package content, plan of an installation applied only by the user's click. Hosts without the extension keep the text answers.

### Changed

- `catalog_search` searches the official catalog with no setup, and shows each result as a short card: name, version, tools, rating, GitHub stars, description, the name to install and the web page of the package. The catalog view shows the rating and the stars too.
- Search cards and the catalog view also show the install count. Notices of `ahub` (such as the one about anonymous install counts) come as `Note:` lines, which `package_install` asks the assistant to pass on to the user.

## [0.1.0] - 2026-11-14

### Added

- Seven MCP tools on top of `ahub --json`: `catalog_search`, `package_info`, `list_installed`, `list_outdated`, `package_install`, `package_update`, `package_remove`.
- Two-step installation, update and removal (`planHash`).
