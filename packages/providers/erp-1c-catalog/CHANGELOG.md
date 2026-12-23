# @gorgo/medusa-1c

## 0.5.3

### Bug Fixes

- make the 1c icon readable at small sizes by [@gorgohead](https://github.com/gorgohead) in [`41a8d8b`](https://github.com/gorgojs/medusa-integrations/commit/41a8d8b769766fff0529b4330397867ed5168dce)

## 0.5.2

### Bug Fixes

- replace the 1c logo with the medusa and 1c icon by [@gorgohead](https://github.com/gorgohead) in [`ef74bc3`](https://github.com/gorgojs/medusa-integrations/commit/ef74bc3e8bf5209013fbd24df1a1f95e7c2ee70a)

### Documentation

- name the catalog edition in the readme header image by [@gorgohead](https://github.com/gorgohead) in [`02f53e9`](https://github.com/gorgojs/medusa-integrations/commit/02f53e959e1cabd9407f7da8b5eeb333d3da0247)

## 0.5.1

### Refactoring

- move the package to packages/providers/erp-1c-catalog by [@gorgohead](https://github.com/gorgohead) in [`b1252f3`](https://github.com/gorgojs/medusa-integrations/commit/b1252f3b7e5efdd1e8e16c9601d3b3694a98507e)

## 0.5.0

### Features

- require medusa 2.23 and build the admin on react 19 by [@ttokyose](https://github.com/ttokyose) in [`9cf243c`](https://github.com/gorgojs/medusa-integrations/commit/9cf243c5f0dc0f3fb5666b4c10d9c0b4a69635c6)

### Documentation

- drop the beta note of the paid edition from the readme by [@gorgohead](https://github.com/gorgohead) in [`3da8ef2`](https://github.com/gorgojs/medusa-integrations/commit/3da8ef29cfc64ffac63d3147e72748a67c79abaf)

- link the plugin page in the gorgo catalog from the readme by [@gorgohead](https://github.com/gorgohead) in [`caabb21`](https://github.com/gorgojs/medusa-integrations/commit/caabb21a626ed9eb3c846c052e8b347523904d59)

## 0.4.0

### Highlights

- **Upgrade to Integration Module 2.0.** This release requires [`@gorgo/medusa-integration`](https://www.npmjs.com/package/@gorgo/medusa-integration) 2.x, which needs Medusa v2.21.0 or later. Update both packages in one step, `yarn add @gorgo/medusa-integration@^2.0.0 @gorgo/medusa-1c@^0.4.0`, then run `npx medusa db:migrate`, which adds the change history and moves the settings of a registration without an `id` to the key of the instance `default`, and restart the server. The plugin's settings and the exchange with 1C keep working as they are. The [upgrade guide](https://docs.gorgojs.com/medusa-modules/integration/changelog) of the module lists what to check in your own code.
- **Change history of the settings.** The Integration Module records who changed which 1C:Enterprise Catalog settings and when, with the value before and after. Secrets stay out of it. The **Change History** section of the integration's page shows the five latest changes, and the **Change History** page under **Settings → Integrations** lists every change, with a search and filters by integration, event, author, and date.
- **Search by name.** The **Integrations** page finds the integration by its name in the interface language, not only by its identifier.
- **Everything else in 2.0.** Metadata and a **JSON** section on the integration's page, secrets stored with a format version, startup warnings for provider authors, the renamed `AbstractIntegrationProviderService`, and the rewritten documentation are in the [module's changelog](https://docs.gorgojs.com/medusa-modules/integration/changelog).

### Features

- move the admin translations to the gorgo namespace by [@KaneFlak](https://github.com/KaneFlak) in [`8098d63`](https://github.com/gorgojs/medusa-integrations/commit/8098d63a6b4c516df11ecb7ff48fcb304bebae85)

### Bug Fixes

- stop moving the settings saved under int_1c, which the paid 1c plugin owns by [@KaneFlak](https://github.com/KaneFlak) in [`0635035`](https://github.com/gorgojs/medusa-integrations/commit/0635035f5df00aedc4468d8abbd0ec7c404b2ab6)

### Dependencies

- Updated dependencies:
  - @gorgo/medusa-integration@2.0.0

## 0.3.3

### Documentation

- show the medusa-config registration in the readme by [@ttokyose](https://github.com/ttokyose) in [#521](https://github.com/gorgojs/medusa-integrations/pull/521) ([`598245d`](https://github.com/gorgojs/medusa-integrations/commit/598245ddd374177258ba9283baa0ba70222f9620))

## 0.3.2

### Documentation

- link the maintenance page from the readme by [@gorgohead](https://github.com/gorgohead) in [`2fb0875`](https://github.com/gorgojs/medusa-integrations/commit/2fb08758227db11067eca108c387e67863cb8f24)

## 0.3.1

### Bug Fixes

- require node.js 22.23.4, 24.22.1, 26.12.1 or later by [@gorgohead](https://github.com/gorgohead) in [#514](https://github.com/gorgojs/medusa-integrations/pull/514) ([`9402e4a`](https://github.com/gorgojs/medusa-integrations/commit/9402e4a7199405fbf1ad82ad5aeae871abee68db))

### Dependencies

- Updated dependencies:
  - @gorgo/telemetry@1.4.1

## 0.3.0

### Features

- rename the provider identifier to 1c-catalog by [@gorgohead](https://github.com/gorgohead) in [`201c593`](https://github.com/gorgojs/medusa-integrations/commit/201c593c12b75b5d54bcbf38494f2139d1fb51d3)

### Bug Fixes

- rename the integration to 1c:enterprise catalog by [@gorgohead](https://github.com/gorgohead) in [`bc15cc9`](https://github.com/gorgojs/medusa-integrations/commit/bc15cc9cc4c4504dfb5088a43cd74a72ce4eb8a1)

## 0.2.0

### Highlights

- **Migrated to the Integration Module.** 1C is now configured in the Admin under **Settings → Integrations**, powered by the new [`@gorgo/medusa-integration`](https://www.npmjs.com/package/@gorgo/medusa-integration) module. Credentials are no longer read from `medusa-config` and env — a store admin fills in the settings form, secrets are encrypted at rest (AES-256-GCM), and the provider resolves the validated, decrypted config at runtime. No code edits and no redeploys to change settings.

## 0.1.12

### Bug Fixes

- fix 1c-build by [@gorgohead](https://github.com/gorgohead) in [`9280f8b`](https://github.com/gorgojs/medusa-integrations/commit/9280f8b9d8a634942b52aa7b1f227579c511a40b)

## 0.1.11

### Chores

- upgrade Medusa versions and fix dependencies by [@gorgohead](https://github.com/gorgohead) in [`72fe8cf`](https://github.com/gorgojs/medusa-integrations/commit/72fe8cf32261cd3e44170bd64238587eebb43b2f)

## 0.1.10

### Documentation

- change link in doc pages by [@ttokyose](https://github.com/ttokyose) in [#320](https://github.com/gorgojs/medusa-integrations/pull/320) ([`1ff8ae9`](https://github.com/gorgojs/medusa-integrations/commit/1ff8ae9e3f72a3002ca3cb122cce641f11f77edc))

## 0.1.9

### Documentation

- change chat link by [@gorgohead](https://github.com/gorgohead) in [`7908c47`](https://github.com/gorgojs/medusa-integrations/commit/7908c470f04d7e9b388ed134e4b6df90f42f6cae)

## 0.1.8

### Bug Fixes

- add badjes to main, fix readmes, change scripts by [@Ghost1863](https://github.com/Ghost1863) in [#308](https://github.com/gorgojs/medusa-integrations/pull/308) ([`356bca7`](https://github.com/gorgojs/medusa-integrations/commit/356bca788e7ca8a59f65c0bef0c31ac68ca4f3c3))

## 0.1.7

### Documentation

- test on Medusa v2.15.3 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#265](https://github.com/gorgojs/medusa-integrations/pull/265) ([`d2cd44a`](https://github.com/gorgojs/medusa-integrations/commit/d2cd44a3fbe4fa1db50b6c63a9bc4683a48de459))

## 0.1.6

### Documentation

- add plugins logo by [@ttokyose](https://github.com/ttokyose) in [#253](https://github.com/gorgojs/medusa-integrations/pull/253) ([`98e79cd`](https://github.com/gorgojs/medusa-integrations/commit/98e79cd66117c0be832c4cafa265d2653d1754cc))

## 0.1.5

### Chores

- align telemetry by [@gorgohead](https://github.com/gorgohead) in [`6586436`](https://github.com/gorgojs/medusa-integrations/commit/65864366a1e75568cd70f4674e73789f30f527fa)

## 0.1.4

### Documentation

- test on Medusa v2.15.2 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#248](https://github.com/gorgojs/medusa-integrations/pull/248) ([`44351ab`](https://github.com/gorgojs/medusa-integrations/commit/44351abcafb01ffa8f2c9e08fc98f3c359444b8d))

- test on Medusa v2.15.1 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#244](https://github.com/gorgojs/medusa-integrations/pull/244) ([`eefd1db`](https://github.com/gorgojs/medusa-integrations/commit/eefd1dbb0762f0e6bb9b5916386a26ef8d3a266c))

## 0.1.3

### Documentation

- test on Medusa v2.14.2 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#239](https://github.com/gorgojs/medusa-integrations/pull/239) ([`bcd8eaf`](https://github.com/gorgojs/medusa-integrations/commit/bcd8eafeed495dbb752840322fafe9be84a8fd57))

## 0.1.2

### Documentation

- test on Medusa v2.14.1 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#230](https://github.com/gorgojs/medusa-integrations/pull/230) ([`433f939`](https://github.com/gorgojs/medusa-integrations/commit/433f9399809b19b43ac5386a41674f78e99db264))

## 0.1.1

### Documentation

- improve readme by [@gorgohead](https://github.com/gorgohead) in [#212](https://github.com/gorgojs/medusa-integrations/pull/212) ([`7232152`](https://github.com/gorgojs/medusa-integrations/commit/7232152af5fcdcf57bc6ca53ade54327e55ee605))

## 0.1.0

### Features

- improve plugin and 1c model ([#208](https://github.com/gorgojs/medusa-integrations/issues/208)) by [@ca11ba](https://github.com/ca11ba) in [#208](https://github.com/gorgojs/medusa-integrations/pull/208) ([`f03c62d`](https://github.com/gorgojs/medusa-integrations/commit/f03c62d7158aa20bee5003b5c3791d75a855dd51))

## 0.0.18

### Documentation

- improve readme and docs by [@gorgohead](https://github.com/gorgohead) in [#198](https://github.com/gorgojs/medusa-integrations/pull/198) ([`39cbe47`](https://github.com/gorgojs/medusa-integrations/commit/39cbe4766b87fa64d538961ac614e00679e45bf9))

## 0.0.17

### Patch Changes

- Test on Medusa 2.13.4

## 0.0.16

### Patch Changes

- Test on Medusa 2.12.5

## 0.0.15

### Patch Changes

- Fix keywords

## 0.0.14

### Patch Changes

- Test on Medusa 2.12.3

## 0.0.13

### Patch Changes

- Test on Medusa 2.12.2

## 0.0.12

### Patch Changes

- Update readme

## 0.0.11

### Patch Changes

- Test on Medusa 2.11.3

## 0.0.10

### Patch Changes

- Test on Medusa 2.11.2

## 0.0.9

### Patch Changes

- Test on Medusa 2.11.1

## 0.0.8

### Patch Changes

- Move docs to Gorgo documentation docs.gorgojs.com

## 0.0.7

### Patch Changes

- Test on Medusa 2.10.3

## 0.0.6

### Patch Changes

- Test on Medusa 2.10.2

## 0.0.5

### Patch Changes

- Test on Medusa 2.10.1

## 0.0.4

### Patch Changes

- Update Telegram links

## 0.0.3

### Patch Changes

- Test on Medusa 2.9.0

## 0.0.2

### Patch Changes

- Initial WIP version
