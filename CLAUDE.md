# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

## Repository Structure

This repository is organized as a Yarn v4 monorepo with shared workspaces for plugin packages.

```text
├── examples/
│   ├── all-integrations/
│   ├── erp-1c-catalog/
│   ├── event-log/
│   ├── feed-yandex/
│   ├── fulfillment-apiship/
│   ├── monitoring/
│   ├── payment-robokassa/
│   ├── payment-tkassa/
│   └── payment-yookassa/
├── integration-tests/
│   ├── erp-1c-catalog/
│   ├── event-log/
│   ├── feed-yandex/
│   ├── fulfillment-apiship/
│   ├── integration/
│   ├── payment-robokassa/
│   ├── payment-tkassa/
│   └── payment-yookassa/
├── packages/
│   ├── modules/
│   │   ├── event-log/
│   │   └── integration/
│   ├── providers/
│   │   ├── erp-1c-catalog/
│   │   ├── feed-yandex/
│   │   ├── fulfillment-apiship/
│   │   ├── payment-robokassa/
│   │   ├── payment-tkassa/
│   │   └── payment-yookassa/
│   └── utils/
│       ├── event-logger/
│       ├── license/
│       ├── monitoring/
│       └── telemetry/
├── scripts/
└── docs/                            # documentation content (built by gorgo/packages/docs)
    ├── licensing/
    ├── medusa-integrations/
    ├── medusa-modules/
    ├── medusa-starters/
    ├── resources/
    └── tools/
```

> The documentation **site builder** lives in the private `gorgojs/gorgo` repo at `packages/docs`. This repo holds only the docs **content** (MDX); the builder syncs it in at build time.

> **Publishing a page in one language first?** Put `draft: true` in the frontmatter of the language that isn't ready (`en.mdx` or `ru.mdx`). That page 404s in its language and drops out of the menus, the sitemap, hreflang, `llms.txt` and search, while the other language stays published. A link to it from a published page in that language renders as plain text. Keep both files and their structure, so `check-docs-parity` still passes.

## Essential Commands

### Monorepo Commands

```bash
yarn install                          # Install all dependencies (triggers husky setup)

 # Update Medusa version across examples
yarn update <version> [example] [-s|--single] [--skip-build]
# e.g.: yarn update 2.14.0 feed-yandex --single --skip-build

# Changesets (versioning & publishing)
yarn changeset                        # Interactively create a changeset
yarn changeset version                # Bump versions and update CHANGELOGs
yarn changeset publish                # Publish packages to npm
```

### Per-Package (Per-Plugin) Commands

Run inside `packages/<name>/`:

```bash
# development
yarn dev                              # Publish locally then start dev watch mode
```

### Per-Example Commands

Run inside `examples/<name>/medusa`:

```bash
yarn install                          # Install all dependencies 
yarn dev                              # Run in development mode
yarn dev:tunnel                       # Run in development mode with tunneling

# testing
yarn test:integration:http            # HTTP integration tests 
yarn test:integration:modules         # Module integration tests
yarn test:unit                        # Unit tests
```

Run inside `examples/<name>/medusa-storefront`:

```bash
yarn install                          # Install all dependencies 
yarn dev                              # Run in development mode
yarn dev:tunnel                       # Run in development mode with tunneling
```

## Commit Conventions

Commits must follow [Conventional Commits](https://www.conventionalcommits.org/) — enforced by commitlint.

**Scope is required** and must be one of:

- Package scope from `packages/modules/` and `packages/providers/` (folder name as-is):
  - `integration`
  - `event-log`
  - `erp-1c-catalog`
  - `feed-yandex`
  - `fulfillment-apiship`
  - `payment-robokassa`
  - `payment-tkassa`
  - `payment-yookassa`
- Package scope from `packages/utils/` (folder name as-is):
  - `event-logger`
  - `license`
  - `monitoring`
  - `telemetry`
- Repo-level:
  - `deps`
  - `release`
  - `docs`
  - `root`

Examples:

```
feat(feed-yandex): add price filter support
fix(payment-robokassa): handle webhook timeout
chore(deps): bump @medusajs/medusa to 2.14.0
```

Scope maps directly to changeset bump type: `feat` → minor, `fix/perf/refactor/docs/revert/test` → patch, breaking (`!`) → major.

## Changelog Generation

`CHANGELOG.md` entries read `<description> by @author in #<pr> (<commit>)` (the `#<pr>` is omitted for direct pushes) and are grouped by **commit type**, not by semver bump (the bump is conveyed by the version number itself). The pipeline:

1. `scripts/generate-changesets.js` turns conventional commits into changesets and stamps each with `commit:` and `author: @<git-author>` (resolved in one GraphQL batch via `scripts/github-authors.js`). The `author:` line makes the credit the **commit author**, not the PR author — `@changesets/changelog-github` otherwise overrides it with the PR author. The description has any trailing ` (#<pr>)` (added by GitHub squash merges) stripped, and the commit body is dropped except a `BREAKING CHANGE:` footer.
2. `changeset version` uses stock `@changesets/changelog-github` (configured in `.changeset/config.json`) to render entries; `scripts/format-changelog.js` (wired into `release:version`) then **reformats** each line to `… by @author in #<pr> (<commit>)` and **regroups** the new version block into sections — Highlights, Breaking Changes, Features, Bug Fixes, …, Chores, Dependencies — deriving the section from each commit's conventional type. It reformats **only the changelogs `changeset version` changed** this release (via `git status`), and within each only the **newest block** — so unreleased packages and any manual edits are left untouched. Idempotent.

> CI pins Node to `24.16.0` in `publish.yml`: Node 24.17+/undici intermittently drops the `@changesets/get-github-info` GraphQL call with `Premature close`, failing `changeset version` (changesets#2115).

Section logic and line reformatting live in `scripts/changelog-utils.js`. A commit lands in **Highlights** if its body contains a `Highlight` trailer (a line that is just `Highlight`). Blocks with no commit link (pre-automation entries) are left untouched. `scripts/rewrite-changelogs.js` is the one-off tool that applied this format to historical changelogs.

## Package Architecture

### Source structure (inside package/<name>/src/)

Not every package uses every directory — include only what the plugin needs.

```
src/
├── admin/          # React admin UI
│   ├── routes/         # UI-routes extending Medusa Admin
│   └── components/     # shared UI
│   ├── hooks/          # React hooks
│   ├── lib/            # admin-only helpers (e.g. sdk.ts)
│   ├── widgets/        # UI-widgets extending Medusa Admin
│   └── i18n/           # i18next JSON locales
├── api/            # REST route handlers
│   ├── admin/          # authenticated admin endpoints
│   └── {store,hooks}/  # public / webhook endpoints
├── modules/        # Medusa modules
│   └── <name>/
│       ├── index.ts            # Module(<NAME>, { service })
│       ├── service.ts          # extends MedusaService({ Model })
│       ├── models/             # model.define(...)
│       ├── migrations/         # generated migrations
│       └── loaders/            # optional module loaders
├── providers/      # Medusa providers (payment / fulfillment / ...)
│   └── <name>/
│       ├── index.ts            # ModuleProvider(Modules.X, { services })
│       └── service.ts          # extends AbstractXProvider
├── workflows/      # Medusa workflows + steps
│   ├── <name>/
│   │   ├── index.ts            # createWorkflow(...)
│   │   └── steps/              # createStep(...)
│   └── index.ts                # barrel re-export
├── jobs/           # scheduled background jobs
├── lib/            # cross-cutting libraries used by the package
├── utils/          # small utility helpers
├── data/           # static data / fixtures / seed files
└── types/          # shared TypeScript types (barrel via index.ts)
```

### TypeScript

All packages target ES2021, Module Node16, with SWC for ts-node. Build output includes both `.js` (CJS) and `.mjs` (ESM) for the admin bundle.

## MCP

Use the **medusa** MCP (`docs.medusajs.com`) for Medusa v2 APIs and patterns, and **context7** (shipped in `.mcp.json`) for third-party SDK docs — prefer both over memory.

## CI/CD

| Workflow | Trigger | Purpose |
|---|---|---|
| `publish.yml` | Push to main (packages/**) | Auto-generate changesets → version → publish to npm |
| `update-medusa-version.yml` | Daily 6 AM + manual | Check latest Medusa, run integration tests, open update PR |
| `notify-deploy-docs.yml` | Push to main (docs/**) | Notify automation repo (`gorgo-docs-updated`) to rebuild & deploy docs |

## Claude Code setup

Skills, agents and slash commands don't come from this repo. They come from the `gorgo` plugin in
the private `gorgojs/claude-plugins` repo, which the Gorgo organization on claude.ai turns on for
every team member through managed settings, with auto-update. Nothing in this repo enables it, neither
a committed `.claude/settings.json` nor a local `.claude/settings.local.json`, and a leftover plugin
block in either can go.

External contributors don't get the plugin and don't need it.

## Workflow: Research → Plan → Implement

Three slash commands drive non-trivial work. Their outputs go to the private **`gorgojs/thoughts`**
repo, not into this one: this repo is public, and it has no `thoughts/` directory at all.

- **`/research`** — spawn parallel agents to document how existing code works. Output: `repos/medusa-integrations/research/YYYY-MM-DD-topic.md` in `gorgojs/thoughts`.
- **`/create_plan`** — interactive planning with phased implementation, automated + manual verification criteria. Output: `repos/medusa-integrations/plans/YYYY-MM-DD-topic.md` in `gorgojs/thoughts`. Link it from the pull request description.
- **`/implement_plan`** — execute an approved plan phase by phase, checking off items and pausing for manual verification.

Read what's already in `gorgojs/thoughts` before re-exploring the same area. The conventions are in the `thoughts` skill of the `gorgo` plugin.

### Sub-agents

Four specialized read-only agents ship with the `gorgo` plugin:

- **codebase-locator** — WHERE files live (Grep/Glob/LS)
- **codebase-analyzer** — HOW code works (Read + search)
- **codebase-pattern-finder** — existing examples to model after
- **web-search-researcher** — external docs (Medusa v2, third-party SDKs)

Run them in parallel when investigating independent areas. Their selection guide is
`agents/README.md` in the plugin repo.

## Examples

Each `examples/<name>/` contains a standalone Medusa project with the plugin pre-installed. They serve as integration test environments — the CI `update-medusa-version.yml` workflow runs `update.sh` against them. When developing a plugin, link it locally using `yalc` (`.yalc/` is gitignored).

`scripts/packages.json` is the single table tying the three names together: a package scope (the `packages/**` folder name, also the commit scope), the examples it ships, and the `integration-tests/` workspace covering each. **The names do not derive from each other** — `integration` ships `examples/all-integrations`, tested by `integration-tests/integration`. `scripts/packages.sh` is the bash view of the same table, sourced by `update.sh` and `test-and-bump.sh`.

## Medusa version badges

`.badges/medusa-<package-scope>.json` is a [shields.io endpoint](https://shields.io/badges/endpoint-badge) rendering the *Tested with Medusa* badge in `packages/**/README*.md`. One badge per **package**, never per example:

- `scripts/resolve-version-delta.js` compares each badge against the latest published `@medusajs/medusa` and outputs the outdated package scopes;
- `scripts/test-and-bump.sh` bumps and tests every example of those packages and rewrites `.badges/medusa-<scope>.json` only when **all** of a package's examples pass — a package with a failing example keeps its old badge and all of its examples are reverted, so the PR never ships a bump the badge does not cover.

> `test-and-bump.sh` deletes `yarn.lock` before installing on purpose. Plugins depend on `@medusajs/*` through `^` ranges, and yarn will not re-resolve a range the lockfile already satisfies — a bumped example then loads two copies of `@medusajs/utils` and the integration tests die on broken DML/MikroORM metadata (`Cannot read properties of undefined (reading 'collection')`). The cost is unrelated transitive drift in every update PR.
