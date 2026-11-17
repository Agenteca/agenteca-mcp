# Changelog

This project follows [Semantic Versioning](https://semver.org/) and the
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format.

## [Unreleased]

### Changed

- `catalog_search` searches the official catalog with no setup, and shows each result as a short card: name, version, tools, description, the name to install and the web page of the package.

## [0.1.0] - 2026-11-14

### Added

- Seven MCP tools on top of `ahub --json`: `catalog_search`, `package_info`, `list_installed`, `list_outdated`, `package_install`, `package_update`, `package_remove`.
- Two-step installation, update and removal (`planHash`).
