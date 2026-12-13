# Changelog

This project follows [Semantic Versioning](https://semver.org/) and the
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format.

## [Unreleased]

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
