# @gorgo/medusa-payment-yookassa

## 3.0.0

### Dependencies

- Updated dependencies:
  - @gorgo/medusa-integration@3.0.0

## 2.2.0

### Features

- require medusa 2.23 and build the admin on react 19 by [@ttokyose](https://github.com/ttokyose) in [`9cf243c`](https://github.com/gorgojs/medusa-integrations/commit/9cf243c5f0dc0f3fb5666b4c10d9c0b4a69635c6)

### Documentation

- link the plugin page in the gorgo catalog from the readme by [@gorgohead](https://github.com/gorgohead) in [`252fcc5`](https://github.com/gorgojs/medusa-integrations/commit/252fcc5dcc6cfb38838937d19565896835499dcd)

- point the demo video at the latest cut by [@gorgohead](https://github.com/gorgohead) in [`1c695e8`](https://github.com/gorgojs/medusa-integrations/commit/1c695e8e33ee644ccf5b79a2120cb61ba8af8361)

## 2.1.0

### Highlights

- **Upgrade to Integration Module 2.0.** This release requires [`@gorgo/medusa-integration`](https://www.npmjs.com/package/@gorgo/medusa-integration) 2.x, which needs Medusa v2.21.0 or later. Update both packages in one step, `yarn add @gorgo/medusa-integration@^2.0.0 @gorgo/medusa-payment-yookassa@^2.1.0`, then run `npx medusa db:migrate`, which adds the change history and moves the settings of a registration without an `id` to the key of the instance `default`, and restart the server. The plugin's settings and the storefront integration keep working as they are. The [upgrade guide](https://docs.gorgojs.com/medusa-modules/integration/changelog) of the module lists what to check in your own code.
- **Change history of the settings.** The Integration Module records who changed which YooKassa settings and when, with the value before and after. Secrets stay out of it. The **Change History** section of the integration's page shows the five latest changes, and the **Change History** page under **Settings → Integrations** lists every change, with a search and filters by integration, event, author, and date.
- **Search by name.** The **Integrations** page finds the integration by its name in the interface language, not only by its identifier.
- **Everything else in 2.0.** Metadata and a **JSON** section on the integration's page, secrets stored with a format version, startup warnings for provider authors, the renamed `AbstractIntegrationProviderService`, and the rewritten documentation are in the [module's changelog](https://docs.gorgojs.com/medusa-modules/integration/changelog).

### Features

- move the admin translations to the gorgo namespace by [@KaneFlak](https://github.com/KaneFlak) in [`8098d63`](https://github.com/gorgojs/medusa-integrations/commit/8098d63a6b4c516df11ecb7ff48fcb304bebae85)

### Dependencies

- Updated dependencies:
  - @gorgo/medusa-integration@2.0.0

## 2.0.9

### Bug Fixes

- replace the unmaintained yoo-checkout client with a bundled one by [@ttokyose](https://github.com/ttokyose) in [#521](https://github.com/gorgojs/medusa-integrations/pull/521) ([`524eb2b`](https://github.com/gorgojs/medusa-integrations/commit/524eb2b098999917319ddf2dfa5f020028657d0b))

### Documentation

- show the medusa-config registration in the readme by [@ttokyose](https://github.com/ttokyose) in [#521](https://github.com/gorgojs/medusa-integrations/pull/521) ([`598245d`](https://github.com/gorgojs/medusa-integrations/commit/598245ddd374177258ba9283baa0ba70222f9620))

## 2.0.8

### Documentation

- link the maintenance page from the readme by [@gorgohead](https://github.com/gorgohead) in [`2fb0875`](https://github.com/gorgojs/medusa-integrations/commit/2fb08758227db11067eca108c387e67863cb8f24)

## 2.0.7

### Bug Fixes

- require node.js 22.23.4, 24.22.1, 26.12.1 or later by [@gorgohead](https://github.com/gorgohead) in [#514](https://github.com/gorgojs/medusa-integrations/pull/514) ([`9402e4a`](https://github.com/gorgojs/medusa-integrations/commit/9402e4a7199405fbf1ad82ad5aeae871abee68db))

### Dependencies

- Updated dependencies:
  - @gorgo/telemetry@1.4.1

## 2.0.6

### Documentation

- point the demo video at its versioned file by [@gorgohead](https://github.com/gorgohead) in [`ec10782`](https://github.com/gorgojs/medusa-integrations/commit/ec10782e817ac677eed7af1b2db0b5b2f7cb53f3)

## 2.0.5

### Documentation

- update the demo video posters in the docs and the readme by [@ttokyose](https://github.com/ttokyose) in [#506](https://github.com/gorgojs/medusa-integrations/pull/506) ([`a4e8295`](https://github.com/gorgojs/medusa-integrations/commit/a4e82953c2787f94073918086ced3a087586efb7))

## 2.0.4

### Documentation

- point the demo videos at their new addresses by [@gorgohead](https://github.com/gorgohead) in [`9a44e5b`](https://github.com/gorgojs/medusa-integrations/commit/9a44e5b4b3de0926ab7daaa0f8c7c275b506c532)

## 2.0.3

### Bug Fixes

- use the official tax system names by [@gorgohead](https://github.com/gorgohead) in [`9d18607`](https://github.com/gorgojs/medusa-integrations/commit/9d1860792345f09eba3f48a77c8c2899d7663474)

### Refactoring

- seed the yookassa payment provider from example data by [@gorgohead](https://github.com/gorgohead) in [`704d7ef`](https://github.com/gorgojs/medusa-integrations/commit/704d7ef699093a7eeb92c23123472f84d5b9ef10)

### Documentation

- add a text link to the demo video in the readme by [@gorgohead](https://github.com/gorgohead) in [`a498ddd`](https://github.com/gorgojs/medusa-integrations/commit/a498dddf66446288641982ab76e599792143ec5d)

- change promo video by [@ttokyose](https://github.com/ttokyose) in [`c3378b7`](https://github.com/gorgojs/medusa-integrations/commit/c3378b7ffe7889bd5685e6c40855c2e6cc36089b)

### Chores

- rename environment variables for seeding credentials by [@gorgohead](https://github.com/gorgohead) in [`364c16d`](https://github.com/gorgojs/medusa-integrations/commit/364c16d446b684ef0601d5b55ede1047656a7228)

- change starter by [@ttokyose](https://github.com/ttokyose) in [`350802b`](https://github.com/gorgojs/medusa-integrations/commit/350802b8704d370bd65f634f1934bd1b642e7ab3)

## 2.0.2

### Chores

- update dependencies and peerDependencies across multiple packages by [@gorgohead](https://github.com/gorgohead) in [`10ecafc`](https://github.com/gorgojs/medusa-integrations/commit/10ecafcee59483b46d66a1d101ee1baa0b126e5a)

## 2.0.1

### Refactoring

- add hints for options by [@KaneFlak](https://github.com/KaneFlak) in [`9c9e1ff`](https://github.com/gorgojs/medusa-integrations/commit/9c9e1ffaea590a650d9a663ba159e53fbfe80e45)

- change some number selects to enums by [@KaneFlak](https://github.com/KaneFlak) in [`ed5e09f`](https://github.com/gorgojs/medusa-integrations/commit/ed5e09fdbd7b906c4b7fc116e48773e9bb9c1010)

### Documentation

- add npm badges by [@ca11ba](https://github.com/ca11ba) in [#459](https://github.com/gorgojs/medusa-integrations/pull/459) ([`20dad3e`](https://github.com/gorgojs/medusa-integrations/commit/20dad3e91c2dd24ab4d1f17d33cc8b362a449340))

## 2.0.0

### Highlights

#### Migrated to the Integration Module

YooKassa is now configured in the Admin under **Settings → Integrations**, powered by the new [Integration Module](https://docs.gorgojs.com/medusa-modules/integration). Credentials are no longer read from `medusa-config` and env: a store admin fills in the settings form, secrets are encrypted at rest (AES-256-GCM), and the payment provider resolves the validated, decrypted config at runtime. No code edits and no redeploys to change settings. Read the [announcement](https://gorgojs.com/blog/announcing-medusa-integration-module).

### 🚧 Breaking Changes

- `@gorgo/medusa-integration` is now required. Install it next to the provider, register `@gorgo/medusa-payment-yookassa/providers/integration-yookassa` under it, and set `INTEGRATION_ENCRYPTION_KEY` in the env.
- Provider options in `medusa-config` (`shopId`, `secretKey`, `capture`, `paymentDescription`, `useReceipt`, `taxSystemCode`, and the rest) are no longer read. Re-enter them once in **Settings → Integrations**. The payment provider now takes a single option, `id`, pointing at the integration instance.
- See [Getting Started](https://docs.gorgojs.com/medusa-integrations/yookassa/getting-started) for the full v2 setup. The v1 guide stays at [Getting Started (legacy v1)](https://docs.gorgojs.com/medusa-integrations/yookassa/getting-started-legacy-v1).

## 1.0.5

### Chores

- upgrade Medusa versions and fix dependencies by [@gorgohead](https://github.com/gorgohead) in [`72fe8cf`](https://github.com/gorgojs/medusa-integrations/commit/72fe8cf32261cd3e44170bd64238587eebb43b2f)

## 1.0.4

### Documentation

- update readmes by [@ca11ba](https://github.com/ca11ba) in [#331](https://github.com/gorgojs/medusa-integrations/pull/331) ([`a7e9428`](https://github.com/gorgojs/medusa-integrations/commit/a7e942888f935e19cec4b3557da3a0c027e87cd3))

### Tests

- add unit and integration tests by [@ca11ba](https://github.com/ca11ba) in [#331](https://github.com/gorgojs/medusa-integrations/pull/331) ([`09c86da`](https://github.com/gorgojs/medusa-integrations/commit/09c86da76187d354f5c460bc0d86d89f9be667ef))

## 1.0.3

### Documentation

- minor improve readmes and docs by [@gorgohead](https://github.com/gorgohead) in [#326](https://github.com/gorgojs/medusa-integrations/pull/326) ([`a6dbd74`](https://github.com/gorgojs/medusa-integrations/commit/a6dbd74d0978e4a61a483a6f896efc07766735c4))

## 1.0.2

### Bug Fixes

- update docs and deps by [@ca11ba](https://github.com/ca11ba) in [#322](https://github.com/gorgojs/medusa-integrations/pull/322) ([`018a34c`](https://github.com/gorgojs/medusa-integrations/commit/018a34cecee5c19fd15cedac16f81241eed92231))

## 1.0.1

### Patch Changes

- Package moved to [@gorgo/medusa-payment-yookassa](https://www.npmjs.com/package/@gorgo/medusa-payment-yookassa) under the [gorgojs/medusa-plugins](https://github.com/gorgojs/medusa-integrations) monorepo
- Updated all releated documentation

## 0.0.0 – 1.0.0

Versions 0.0.0 – 1.0.0 were developed and published as [medusa-payment-yookassa](https://www.npmjs.com/package/medusa-payment-yookassa). The changelog for those versions was maintained [here](https://github.com/sergkoudi/medusa-payment-yookassa/blob/main/packages/medusa-payment-yookassa/CHANGELOG.md).
