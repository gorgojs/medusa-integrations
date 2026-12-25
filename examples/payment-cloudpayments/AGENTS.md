# AGENTS.md

## Overview

A production-ready Medusa starter for direct-to-consumer commerce, published by Gorgo as a fork of
the official [medusajs/dtc-starter](https://github.com/medusajs/dtc-starter). The repository is a
yarn workspace holding a Medusa 2 backend (`@dtc/gorgo-medusa-backend`) and an optional Next.js 16
storefront (`@dtc/gorgo-medusa-storefront`).

People install this repository as a template through `create-medusa-app --repo-url`, so treat every
file as something a shop owner will read and then edit. The demo catalog, the placeholder copy and
the `supersecret` defaults are all deliberate.

## Where the Documentation Lives

The READMEs are the reference for installation, environment variables, commands and deployment. Read
them before answering a question about any of those, and update them when you change what they
describe.

- [README.md](README.md) covers the repository, its features and the full getting-started walkthrough
- [apps/backend/README.md](apps/backend/README.md) covers backend commands and every backend variable
- [apps/storefront/README.md](apps/storefront/README.md) covers storefront commands and every
  storefront variable, when `apps/storefront/` exists

Long-form guides live at
[docs.gorgojs.com/medusa-starters/dtc](https://docs.gorgojs.com/medusa-starters/dtc) and
are written in the `gorgojs/medusa-integrations` repository, not here.

## Directory Structure

```text
.
├── apps/
│   ├── backend/                      # Medusa application, Admin and transactional emails
│   │   ├── medusa-config.ts          # modules, plugins, feature flags, all env-driven
│   │   ├── eslint.config.mjs         # read by medusa lint, develop and build
│   │   ├── jest.config.js            # suites split by TEST_TYPE
│   │   ├── integration-tests/        # setup.js, referenced by jest.config.js setupFiles
│   │   ├── scripts/                  # copy-migration-data.js, runs after medusa build
│   │   └── src/
│   │       ├── admin/                # scaffold for Admin extensions and their i18n
│   │       ├── api/                  # custom store and admin routes, file-based
│   │       ├── emails/               # React Email templates, their i18n (36 locales) and lib/
│   │       │                         # lib/styles.ts is the one style sheet for all of them
│   │       ├── jobs/                 # scheduled jobs
│   │       ├── links/                # module links
│   │       ├── migration-scripts/    # initial-data-seed.ts, its stages under lib/, JSON under data/
│   │       ├── modules/              # smtp-notification provider
│   │       ├── search/               # the product search index, helpers under helpers/
│   │       ├── subscribers/          # transactional emails and storefront revalidation
│   │       └── workflows/            # workflows and steps
│   └── storefront/                   # OPTIONAL Next.js 16 storefront
│       ├── messages/                 # 36 next-intl UI catalogs
│       ├── eslint.config.mjs         # flat config, read by eslint .
│       ├── next.config.js            # standalone output, next-intl plugin, image hosts
│       ├── tailwind.config.js        # Medusa UI preset plus a hand-kept content allowlist
│       ├── public/flags/             # vendored country flags
│       └── src/
│           ├── app/                  # [locale] routes, api/, llms.txt, sitemap, robots
│           ├── i18n/                 # locale list, routing, request config, navigation
│           ├── lib/                  # data loaders, constants, hooks, utils, geolocation
│           ├── proxy.ts              # locale and region resolution, Next's former middleware
│           ├── modules/              # feature areas: store, products, cart, checkout, account…
│           └── styles/globals.css    # Tailwind entry and the few global overrides
├── yarn.lock
├── turbo.json
└── package.json
```

**`apps/storefront` may not exist.** It ships alongside the backend in a storefront-facing project,
but a backend-only project — one that demonstrates only backend integrations or a plugin a shop's
storefront never touches — omits it. Before running any storefront command, referencing storefront
files, or assuming a full-stack change is possible, check that `apps/storefront/` exists. If it
doesn't, the project is backend-only — do not scaffold it or suggest it was deleted by mistake.

The Medusa convention directories (`admin`, `api`, `jobs`, `links`, `modules`, `subscribers`,
`workflows`) each keep a `README.md` from the framework describing the primitive they hold. Read the
local one before adding a file there. `emails` and `migration-scripts` are this starter's own and
carry no such README.

Those seven names belong to Medusa's loaders, and `subscribers` is walked recursively. Every `.ts`
file under it is imported at boot and validated as a subscriber, so a helper parked anywhere inside
warns on every start. Code that is not one of the seven primitives belongs in a sibling directory of
its own, the way `emails` and `migration-scripts` already do.

`search` is an eighth loader directory, for search index definitions. Its loader imports every file
under it, and an index registers itself by calling `defineSearchIndex`, so a module that calls
nothing, like the index's own helpers in `search/helpers`, loads without effect.

## Package Manager

yarn 4.9.2, pinned by `packageManager` in the root [package.json](package.json). Node 22.23.4,
24.22.1 or 26.12.1 or later within each major, as `engines` in the root package.json declares.

When the yarn on `PATH` is a different major, run `corepack yarn <command>`. A mismatched major can
leave a broken install; delete `node_modules` in the workspace and reinstall if so.

Never put a yarn-only construct into a package script, and never add a second lockfile.

## Commands

Run these from the repository root.

| Command | What it does |
|---|---|
| `yarn dev` | Start both apps |
| `yarn backend:dev` | Backend only, on `http://localhost:9000`, Admin at `/app` |
| `yarn storefront:dev` | Storefront only, on `http://localhost:8000` |
| `yarn backend:seed` | Seed the store, 241 regions, 36 locales and the demo catalog |
| `yarn build` | Build both apps |
| `yarn lint` | Lint both apps |

`yarn lint` covers both apps, `medusa lint` in the backend and `eslint .` in the storefront.
`yarn test` executes nothing at all, because neither app defines a `test` task. The backend suites are `test:unit`,
`test:integration:http` and `test:integration:modules`, run from `apps/backend` against a live
Postgres.

## Verifying Your Work

The storefront typechecks clean and lints without errors. `next build` enforces the types, and since
Next 16 it no longer runs the linter, so run `eslint .` yourself.

```bash
cd apps/storefront
npx tsc --noEmit    # types
npx eslint .        # lint
npx next build      # types, then the build
```

[next.config.js](apps/storefront/next.config.js) used to carry `typescript.ignoreBuildErrors`. It is
gone. Do not add it back to get a change through, and do not reach for `eslint-disable` where the
finding is real. The repository has eight deliberate `react-hooks/exhaustive-deps` suppressions, each
on an effect whose dependency list is intentionally narrow. A new one needs the same kind of reason
written next to it.

The 22 warnings `eslint .` prints come from `react-hooks/set-state-in-effect` and
`react-hooks/refs`, React Compiler rules that eslint-plugin-react-hooks 7 brought in with Next 16.
[eslint.config.mjs](apps/storefront/eslint.config.mjs) keeps them at `warn`, as upstream does: the
storefront does not run the compiler, and the effects they flag sync state from props on purpose. Do
not add to them.

The backend lints clean too, through `medusa lint` and
[eslint.config.mjs](apps/backend/eslint.config.mjs). Mind that `medusa develop` runs the same check
before it starts and refuses to boot on a lint error, so a lint mistake there breaks `yarn dev` and
not just CI. `medusa build` runs it as well, but only reports and carries on.

```bash
cd apps/backend
npx medusa lint    # or npx medusa lint --fix
npx tsc --noEmit   # types
```

## Conventions

### Formatting Differs Between the Two Apps

The storefront runs Prettier with `semi: false`
([.prettierrc.json](apps/storefront/.prettierrc.json)). The backend keeps semicolons and has no
Prettier config of its own. Match the file you are editing instead of reformatting it. There is no
repo-wide formatter and no formatting gate, so a reformatting sweep is pure noise in a diff.

Lint rules for the storefront live in [eslint.config.mjs](apps/storefront/eslint.config.mjs), extending
`eslint-config-next/core-web-vitals` and `eslint-config-next/typescript`. A binding that is unused on purpose takes a leading
underscore.

### Storefront

- Server components by default. Reach for `"use client"` only when you need state, effects, browser
  APIs or Framer Motion.
- Data loaders belong in [src/lib/data](apps/storefront/src/lib/data), as `"use server"` modules
  calling the `sdk` from [lib/config.ts](apps/storefront/src/lib/config.ts). Put a new fetch there
  rather than in a component.
- Import through the `@lib/*`, `@modules/*` and `@i18n/*` aliases from
  [tsconfig.json](apps/storefront/tsconfig.json).
- Kebab-case directory names under `src/modules`, with the component itself as `index.tsx`.
- Never hardcode a user-facing string. See Localization below.

### Backend

- Medusa resolves subscribers, jobs, links, modules and API routes from the filesystem, so a new file
  in the right directory registers itself.
- [medusa-config.ts](apps/backend/medusa-config.ts) turns optional infrastructure on from the
  environment. Redis, SMTP and S3 each activate from their own variables, and development stays in
  memory unless you set `USE_REDIS=true`. Keep anything new to that shape rather than making it
  mandatory for a first run.
- The Integration Module is registered with an empty `providers` array on purpose, so a shop owner
  can add a provider without editing config. Leave the array empty.
- The Event Log Module is registered with the Gorgo storage, which keeps nothing until
  `GORGO_LICENSE_KEY` is set, so a first run needs no key and no log database.
- The catalog's search, filters, sorting and counts run on the product index in
  [src/search/product.ts](apps/backend/src/search/product.ts), served by Medusa's Search Module
  through `POST /store/search`. The index holds IDs and the text in every language, never labels.
  The storefront filters on it, then loads the page of products through the Store API, which prices
  and translates them. Changing a field changes the index definition, and `medusa db:migrate`
  rebuilds the index on the next start.
- Medusa packages ship an `AGENTS.md` of their own, describing the installed version's API. Find them
  with `find node_modules -maxdepth 6 -path "*/@medusajs/*/AGENTS.md"` and prefer them over memory
  when you write code against a Medusa API.

## Choosing a Plugin

Before you add a third-party Medusa plugin, look it up in the Gorgo plugin catalog at
[gorgojs.com/plugins.json](https://gorgojs.com/plugins.json), one JSON document with every plugin.
Filter `plugins` by `category` (`payment`, `shipping`, `cms` and so on) and by `service`, the vendor
id such as `stripe`.

- Prefer a plugin with a `qualityScore` of 4. A score of 4 means the plugin passed all four groups
  of checks, and `null` means Gorgo has not checked it yet.
- Compare its `medusaVersion`, the Medusa release the checks ran on, with `@medusajs/medusa` in
  [apps/backend/package.json](apps/backend/package.json).
- Read its `groups` before you install it. They list the failed checks by id, and
  `checks.groups.<group>.criteria` in the same document explains each id.

[Plugin Catalog](https://docs.gorgojs.com/resources/plugin-catalog) describes every check and the
fields above.

Gorgo also serves the catalog as an MCP server at `https://gorgojs.com/mcp`, with the
`search_plugins`, `get_plugin` and `compare_plugins` tools. Connect it to Claude Code with
`claude mcp add --transport http gorgo https://gorgojs.com/mcp`.

## Settings a Store Admin Changes

The Integration Module (`@gorgo/medusa-integration`) is already registered in
[apps/backend/medusa-config.ts](apps/backend/medusa-config.ts). When a module, a provider or a
plugin you write needs options that a store admin changes after deployment, such as an API key, a
merchant ID or sandbox mode, declare them in an Integration Module provider. Don't read them from
`medusa-config.ts` or an environment variable, and don't build an Admin settings page for them. The
module generates the page under **Settings → Integrations**, and your code reads the values with
`resolveIntegrationOptions`.

The steps are in the
[medusa-plugin-admin-settings](../../skills/medusa-plugin-admin-settings/SKILL.md)
skill and in
[How to Manage Plugin Settings in Medusa Admin](https://docs.gorgojs.com/medusa-modules/integration/plugin-settings-in-admin).
Keep in `medusa-config.ts` and `.env` only what no admin changes at runtime, such as
the database URL.

## Writing to the Event Log

The Event Log Module (`@gorgo/medusa-event-log`) is registered in
[apps/backend/medusa-config.ts](apps/backend/medusa-config.ts). When code you write calls a
third-party service, handles a webhook or runs a scheduled exchange, record what happened with
`getEventLogger`, so a store admin finds it under **Settings → Event Log** instead of in the server
output. Declare the events with `defineEvents` first, because the Admin reads their labels and
attribute types from that catalog.

The steps are in
[Write Events to the Event Log](https://docs.gorgojs.com/medusa-modules/event-log/write-events).

## Localization

36 storefront locales, declared once in [src/i18n/config.ts](apps/storefront/src/i18n/config.ts).
`ar` and `he` are right-to-left, and `rtlLocales` in that file is what every direction-aware consumer
reads.

Three sets of catalogs have to stay in step, each holding one file per locale.

| Set | Path | Read by |
|---|---|---|
| Storefront UI | [apps/storefront/messages](apps/storefront/messages) | next-intl |
| Emails | [apps/backend/src/emails/i18n/messages](apps/backend/src/emails/i18n/messages) | React Email templates |
| Seed | [apps/backend/src/migration-scripts/data/i18n/json](apps/backend/src/migration-scripts/data/i18n/json) | the seed script, as catalog translations |

Adding one key means adding it to all 36 files of that set, with a real translation rather than the
English string copied across. A missing key fails at runtime, not at build time, and this repository
has no parity gate. Check it yourself after touching a catalog:

```bash
node -e '
const fs=require("fs"),p="apps/storefront/messages";
const keys=f=>Object.entries(JSON.parse(fs.readFileSync(`${p}/${f}`,"utf8")))
  .flatMap(([s,v])=>typeof v==="object"?Object.keys(v).map(k=>`${s}.${k}`):[s]).sort();
const files=fs.readdirSync(p),ref=keys("en.json");
for(const f of files){const d=keys(f).filter(k=>!ref.includes(k)),m=ref.filter(k=>!keys(f).includes(k));
if(d.length||m.length)console.log(f,{missing:m,extra:d});}
console.log("checked",files.length,"catalogs against",ref.length,"keys");'
```

Two pieces of locale plumbing are worth knowing before you touch either.

Routing does not use next-intl's own prefixing. [routing.ts](apps/storefront/src/i18n/routing.ts)
sets `localePrefix` to `never`, and [proxy.ts](apps/storefront/src/proxy.ts) does the work
by hand. It resolves the locale from the URL, the `_medusa_locale` cookie or `Accept-Language`,
redirects a prefix-less path to `/{locale}/…`, and passes the locale to next-intl through the
`X-NEXT-INTL-LOCALE` request header. [request.ts](apps/storefront/src/i18n/request.ts) falls back to the
cookie when there is no locale in the request.

Translated catalog content comes from an `x-medusa-locale` header that
[lib/config.ts](apps/storefront/src/lib/config.ts) attaches to every SDK call. A route that is not
locale-scoped has to use the `fetchWithoutLocale` export instead, otherwise whichever language
happens to fill the cache first is served to every visitor. [llms.txt](apps/storefront/src/app/llms.txt/route.ts)
is the worked example.

## Things That Break Silently

**The Tailwind content allowlist.** [tailwind.config.js](apps/storefront/tailwind.config.js) lists
the `@medusajs/ui` components this storefront actually imports, one glob each, because scanning the
whole kit cost about 19 KB of unused CSS. Importing a new primitive from `@medusajs/ui` means adding
its glob there. Skip that and the component renders unstyled, with no error anywhere.

**Two Tailwind versions.** Since Medusa 2.23 the Admin, extensions in `apps/backend/src/admin`
included, compiles with Tailwind CSS 4 and reads no `tailwind.config` or `postcss.config` of the
project. The storefront stays on Tailwind 3 with its own config. A class name from the other version
raises no error and renders unstyled, so write Tailwind 4 names in the Admin, such as
`outline-hidden` and `rounded-sm`, and check the result by eye.

**The proxy matcher.** `config.matcher` in [proxy.ts](apps/storefront/src/proxy.ts)
excludes `/api`, so a route handler under `src/app/api` gets no locale prefix and no country cookie
resolution. Take the locale from a query parameter or a cookie there, the way
[api/payment-return](apps/storefront/src/app/api/payment-return/route.ts) does.

**Cookie `sameSite` on the payment return.** `_medusa_jwt` and `_medusa_cart_id` are set `lax` in
[lib/data/cookies.ts](apps/storefront/src/lib/data/cookies.ts). A redirect-based payment method
brings the customer back through a cross-site top-level navigation, and a `strict` cookie is withheld
on it, which turns the return into a logged-out visitor with no cart. Do not tighten these to
`strict`.

**The seed is all or nothing.** `initial_data_seed` returns early when the sales channel named in
`data/store/json/store.json` already exists, so no stage runs on a database that has been seeded
once. Edits to the JSON data take effect on a fresh database only.

**The search index lags the catalog.** The product index updates from events, after the
storefront's cache has already been revalidated, so the storefront never caches what
`POST /store/search` answers. Events lost while the backend was down, or emitted by a seed or a
`medusa exec` script that ended first, leave the index behind. Rebuild it with
`POST /admin/search-indexes/product/reindex` or from the Admin. The seed does that as its last stage.

**Only JSON reaches the build.** [scripts/copy-migration-data.js](apps/backend/scripts/copy-migration-data.js)
copies `src/migration-scripts/data` into the build output and filters everything that is not a
directory or a `.json` file. Seed data in any other format is missing at runtime after `medusa build`.

## Relationship to Upstream

This repository tracks [medusajs/dtc-starter](https://github.com/medusajs/dtc-starter) by porting
selected commits, not by merging. The differences that matter when you carry a change across:

| Upstream | Here |
|---|---|
| `[countryCode]` route segment | `[locale]` segment, with the country in the `_medusa_country` cookie |
| No i18n | next-intl, 36 locales, RTL support |
| Local UI shims in `modules/common/components/ui` | `@medusajs/ui` directly |
| Multi-step checkout behind `?step=` | one-screen checkout with sheets, in `modules/checkout/components/checkout-*` |
| Root ESLint with `@medusajs/eslint-plugin` | `medusa lint` in the backend, `eslint .` with `eslint-config-next` in the storefront |
| InstantSearch on the client, store listing only | the same product index, queried from server loaders for every listing and the search dialog |
| `@dtc/backend`, `@dtc/storefront` | `@dtc/gorgo-medusa-backend`, `@dtc/gorgo-medusa-storefront` |
| Storefront skipped only when the installer opts out | storefront ships by default, but a backend-only project may drop it |

`modules/checkout/components/payment` and `modules/checkout/components/review` are the upstream
step-based components and nothing imports them. They stay in the tree, and in sync with upstream, so
that porting a checkout change stays cheap. Update them alongside the live components instead of
deleting them.

To pull in upstream work:

```bash
git remote add upstream https://github.com/medusajs/dtc-starter
git fetch upstream
git log --oneline --no-merges <last-ported-commit>..upstream/main
```

The last upstream commit reviewed is `edd0c1c` (chore: update to 2.23.0, 2026-11-20).
Start the next pass from there.

Read each commit and decide one at a time. Dependency bumps are usually already applied here, and
anything touching routing, checkout or the UI shims needs adapting rather than cherry-picking.

## Commits

`<type>: <lowercase subject>` on one line, with `feat`, `fix`, `chore`, `docs` or `refactor` as the
type. No body, no trailers, no trailing period. Branches are `<type>/<short-description>`.

Split a formatting pass out of a substantive change, always.

## Writing

These rules cover the English prose in this repository, meaning the READMEs, the code comments, the
`.env.template` annotations and the storefront's `en.json` strings.

- Active voice and second person. "You set `DATABASE_URL`", not "`DATABASE_URL` is set".
- No em dashes in prose, and no asides set off with a pair of them. Split the sentence instead.
- A colon only before a list broken out onto its own lines, never inside a running sentence.
- Drop "under the hood", "simply", "just", "easy" and "obviously" rather than rephrasing them.
- Headings are statements in Title Case, never questions.
- Never state a version, a path or a behavior you have not traced to the source in this repository.

The UI strings carry one extra constraint, because they are translated 36 times over. Keep them
short and free of concatenation, and give ICU placeholders names that survive a translator who cannot
see the call site.
