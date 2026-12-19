# @gorgo/medusa-payment-tkassa

## 3.0.0

### Dependencies

- Updated dependencies:
  - @gorgo/medusa-integration@3.0.0

## 2.2.0

### Features

- require medusa 2.23 and build the admin on react 19 by [@ttokyose](https://github.com/ttokyose) in [`9cf243c`](https://github.com/gorgojs/medusa-integrations/commit/9cf243c5f0dc0f3fb5666b4c10d9c0b4a69635c6)

### Documentation

- link the plugin page in the gorgo catalog from the readme by [@gorgohead](https://github.com/gorgohead) in [`12e12b0`](https://github.com/gorgojs/medusa-integrations/commit/12e12b0cc6c487207a6b676388703ec6a0490df2)

- point the demo video at the latest cut by [@gorgohead](https://github.com/gorgohead) in [`1c695e8`](https://github.com/gorgojs/medusa-integrations/commit/1c695e8e33ee644ccf5b79a2120cb61ba8af8361)

## 2.1.0

### Highlights

- **Upgrade to Integration Module 2.0.** This release requires [`@gorgo/medusa-integration`](https://www.npmjs.com/package/@gorgo/medusa-integration) 2.x, which needs Medusa v2.21.0 or later. Update both packages in one step, `yarn add @gorgo/medusa-integration@^2.0.0 @gorgo/medusa-payment-tkassa@^2.1.0`, then run `npx medusa db:migrate`, which adds the change history and moves the settings of a registration without an `id` to the key of the instance `default`, and restart the server. The plugin's settings and the storefront integration keep working as they are. The [upgrade guide](https://docs.gorgojs.com/medusa-modules/integration/changelog) of the module lists what to check in your own code.
- **Change history of the settings.** The Integration Module records who changed which T-Kassa settings and when, with the value before and after. Secrets stay out of it. The **Change History** section of the integration's page shows the five latest changes, and the **Change History** page under **Settings → Integrations** lists every change, with a search and filters by integration, event, author, and date.
- **Search by name.** The **Integrations** page finds the integration by its name in the interface language, not only by its identifier.
- **Everything else in 2.0.** Metadata and a **JSON** section on the integration's page, secrets stored with a format version, startup warnings for provider authors, the renamed `AbstractIntegrationProviderService`, and the rewritten documentation are in the [module's changelog](https://docs.gorgojs.com/medusa-modules/integration/changelog).

### Features

- move the admin translations to the gorgo namespace by [@KaneFlak](https://github.com/KaneFlak) in [`8098d63`](https://github.com/gorgojs/medusa-integrations/commit/8098d63a6b4c516df11ecb7ff48fcb304bebae85)

### Documentation

- link the t-kassa sign-up page at its new address by [@gorgohead](https://github.com/gorgohead) in [`e35e517`](https://github.com/gorgojs/medusa-integrations/commit/e35e5178f61a9c5fa8bcad36117eba43c3cacb3d)

### Dependencies

- Updated dependencies:
  - @gorgo/medusa-integration@2.0.0

## 2.0.6

### Bug Fixes

- declare the mit license in package.json by [@ttokyose](https://github.com/ttokyose) in [#521](https://github.com/gorgojs/medusa-integrations/pull/521) ([`a22d0df`](https://github.com/gorgojs/medusa-integrations/commit/a22d0df10500e14ed599b7b8adc6fc990fc24253))

### Documentation

- show the medusa-config registration in the readme by [@ttokyose](https://github.com/ttokyose) in [#521](https://github.com/gorgojs/medusa-integrations/pull/521) ([`598245d`](https://github.com/gorgojs/medusa-integrations/commit/598245ddd374177258ba9283baa0ba70222f9620))

## 2.0.5

### Documentation

- link the maintenance page from the readme by [@gorgohead](https://github.com/gorgohead) in [`2fb0875`](https://github.com/gorgojs/medusa-integrations/commit/2fb08758227db11067eca108c387e67863cb8f24)

## 2.0.4

### Bug Fixes

- require node.js 22.23.4, 24.22.1, 26.12.1 or later by [@gorgohead](https://github.com/gorgohead) in [#514](https://github.com/gorgojs/medusa-integrations/pull/514) ([`9402e4a`](https://github.com/gorgojs/medusa-integrations/commit/9402e4a7199405fbf1ad82ad5aeae871abee68db))

### Dependencies

- Updated dependencies:
  - @gorgo/telemetry@1.4.1

## 2.0.3

### Documentation

- point the demo video at its versioned file by [@gorgohead](https://github.com/gorgohead) in [`1b695d0`](https://github.com/gorgojs/medusa-integrations/commit/1b695d08dc7c54e05097cb99861633fe5a76b3eb)

## 2.0.2

### Documentation

- update the demo video posters in the docs and the readme by [@ttokyose](https://github.com/ttokyose) in [#506](https://github.com/gorgojs/medusa-integrations/pull/506) ([`3e2ddae`](https://github.com/gorgojs/medusa-integrations/commit/3e2ddae662e21a01ac8f2259dc57a20feffb49a2))

## 2.0.1

### Documentation

- point the demo videos at their new addresses by [@gorgohead](https://github.com/gorgohead) in [`9a44e5b`](https://github.com/gorgojs/medusa-integrations/commit/9a44e5b4b3de0926ab7daaa0f8c7c275b506c532)

## 2.0.0

### Highlights

- **Migrated to the Integration Module.** T-Kassa (T-Bank) is now configured in the Admin under **Settings → Integrations**, powered by the new [`@gorgo/medusa-integration`](https://www.npmjs.com/package/@gorgo/medusa-integration) module. Credentials are no longer read from `medusa-config` and env — a store admin fills in the settings form, secrets are encrypted at rest (AES-256-GCM), and the provider resolves the validated, decrypted config at runtime. No code edits and no redeploys to change settings.

## 1.0.0

### Highlights

- Stable release. The T-Kassa (T-Bank) payment provider is production-proven - running on multiple live stores for over 9 months. No breaking changes vs v0.4.9. by [@gorgohead](https://github.com/gorgohead) in [#339](https://github.com/gorgojs/medusa-integrations/pull/339) ([`8f28e41`](https://github.com/gorgojs/medusa-integrations/commit/8f28e414fe7a992e4189f8be4bebd92c33d3dd57))

## 0.4.9

### Chores

- upgrade Medusa versions and fix dependencies by [@gorgohead](https://github.com/gorgohead) in [`72fe8cf`](https://github.com/gorgojs/medusa-integrations/commit/72fe8cf32261cd3e44170bd64238587eebb43b2f)

## 0.4.8

### Documentation

- minor improve readmes and docs by [@gorgohead](https://github.com/gorgohead) in [#326](https://github.com/gorgojs/medusa-integrations/pull/326) ([`a6dbd74`](https://github.com/gorgojs/medusa-integrations/commit/a6dbd74d0978e4a61a483a6f896efc07766735c4))

## 0.4.7

### Documentation

- change link in doc pages by [@ttokyose](https://github.com/ttokyose) in [#320](https://github.com/gorgojs/medusa-integrations/pull/320) ([`1ff8ae9`](https://github.com/gorgojs/medusa-integrations/commit/1ff8ae9e3f72a3002ca3cb122cce641f11f77edc))

## 0.4.6

### Documentation

- change chat link by [@gorgohead](https://github.com/gorgohead) in [`7908c47`](https://github.com/gorgojs/medusa-integrations/commit/7908c470f04d7e9b388ed134e4b6df90f42f6cae)

## 0.4.5

### Bug Fixes

- add badjes to main, fix readmes, change scripts by [@Ghost1863](https://github.com/Ghost1863) in [#308](https://github.com/gorgojs/medusa-integrations/pull/308) ([`356bca7`](https://github.com/gorgojs/medusa-integrations/commit/356bca788e7ca8a59f65c0bef0c31ac68ca4f3c3))

## 0.4.4

### Bug Fixes

- correct 3DS_CHECKING typo and remove integration-tests from package files by [@KaneFlak](https://github.com/KaneFlak) in [#282](https://github.com/gorgojs/medusa-integrations/pull/282) ([`1f64987`](https://github.com/gorgojs/medusa-integrations/commit/1f64987da815c734027a6ba3119cdf8f531842c2))

### Documentation

- improve readme by [@gorgohead](https://github.com/gorgohead) in [#282](https://github.com/gorgojs/medusa-integrations/pull/282) ([`87aefca`](https://github.com/gorgojs/medusa-integrations/commit/87aefca1a88d9560144551af5c52a276ba7a1595))

### Tests

- replace smoke spec with contract and lifecycle integration tests, extend unit tests by [@KaneFlak](https://github.com/KaneFlak) in [#282](https://github.com/gorgojs/medusa-integrations/pull/282) ([`b62d747`](https://github.com/gorgojs/medusa-integrations/commit/b62d7476db4f66d4d532e20b0f2a74fc6992f41a))

## 0.4.3

### Bug Fixes

- fix dependencies by [@gorgohead](https://github.com/gorgohead) in [#265](https://github.com/gorgojs/medusa-integrations/pull/265) ([`6a43601`](https://github.com/gorgojs/medusa-integrations/commit/6a43601776f04edae98c391d583baa5d53d75b14))

### Documentation

- update docs by [@gorgohead](https://github.com/gorgohead) in [#265](https://github.com/gorgojs/medusa-integrations/pull/265) ([`0940641`](https://github.com/gorgojs/medusa-integrations/commit/09406410682d438050c640982c4c46e6d496b6cb))

- test on Medusa v2.15.3 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#265](https://github.com/gorgojs/medusa-integrations/pull/265) ([`d2cd44a`](https://github.com/gorgojs/medusa-integrations/commit/d2cd44a3fbe4fa1db50b6c63a9bc4683a48de459))

### Tests

- add integration test script by [@KaneFlak](https://github.com/KaneFlak) in [#265](https://github.com/gorgojs/medusa-integrations/pull/265) ([`2ef7450`](https://github.com/gorgojs/medusa-integrations/commit/2ef74506d5321c30d7b3f44cbd8c7cac442cb9ee))

- add unit tests for core provider methods and utils by [@KaneFlak](https://github.com/KaneFlak) in [#265](https://github.com/gorgojs/medusa-integrations/pull/265) ([`e47a625`](https://github.com/gorgojs/medusa-integrations/commit/e47a6257c8a5212a4ceee0657c60ab4574ece302))

## 0.4.2

### Documentation

- add plugins logo by [@ttokyose](https://github.com/ttokyose) in [#253](https://github.com/gorgojs/medusa-integrations/pull/253) ([`98e79cd`](https://github.com/gorgojs/medusa-integrations/commit/98e79cd66117c0be832c4cafa265d2653d1754cc))

## 0.4.1

### Chores

- align telemetry by [@gorgohead](https://github.com/gorgohead) in [`6586436`](https://github.com/gorgojs/medusa-integrations/commit/65864366a1e75568cd70f4674e73789f30f527fa)

## 0.4.0

### Features

- add telemetry by [@gorgohead](https://github.com/gorgohead) in [#249](https://github.com/gorgojs/medusa-integrations/pull/249) ([`7f4fca9`](https://github.com/gorgojs/medusa-integrations/commit/7f4fca92882ec00ae3c17d3e61eaee742a073f64))

## 0.3.22

### Documentation

- test on Medusa v2.15.2 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#248](https://github.com/gorgojs/medusa-integrations/pull/248) ([`44351ab`](https://github.com/gorgojs/medusa-integrations/commit/44351abcafb01ffa8f2c9e08fc98f3c359444b8d))

- add used by t-kassa section by [@gorgohead](https://github.com/gorgohead) in [`d919655`](https://github.com/gorgojs/medusa-integrations/commit/d91965567a662d735f2d122058d5c9b9fe2392b9)

- test on Medusa v2.15.1 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#244](https://github.com/gorgojs/medusa-integrations/pull/244) ([`eefd1db`](https://github.com/gorgojs/medusa-integrations/commit/eefd1dbb0762f0e6bb9b5916386a26ef8d3a266c))

## 0.3.21

### Documentation

- test on Medusa v2.14.2 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#239](https://github.com/gorgojs/medusa-integrations/pull/239) ([`bcd8eaf`](https://github.com/gorgojs/medusa-integrations/commit/bcd8eafeed495dbb752840322fafe9be84a8fd57))

## 0.3.20

### Documentation

- test on Medusa v2.14.1 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#230](https://github.com/gorgojs/medusa-integrations/pull/230) ([`433f939`](https://github.com/gorgojs/medusa-integrations/commit/433f9399809b19b43ac5386a41674f78e99db264))

## 0.3.19

### Documentation

- improve readme by [@gorgohead](https://github.com/gorgohead) in [#212](https://github.com/gorgojs/medusa-integrations/pull/212) ([`7232152`](https://github.com/gorgojs/medusa-integrations/commit/7232152af5fcdcf57bc6ca53ade54327e55ee605))

## 0.3.18

### Documentation

- improve readme and docs by [@gorgohead](https://github.com/gorgohead) in [#198](https://github.com/gorgojs/medusa-integrations/pull/198) ([`39cbe47`](https://github.com/gorgojs/medusa-integrations/commit/39cbe4766b87fa64d538961ac614e00679e45bf9))

## 0.3.17

### Patch Changes

- Test on Medusa 2.13.4

## 0.3.16

### Patch Changes

- Fix Readme

## 0.3.15

### Patch Changes

- Test on Medusa 2.13.1

## 0.3.14

### Patch Changes

- Test on Medusa 2.12.5

## 0.3.13

### Patch Changes

- Fix keywords

## 0.3.12

### Patch Changes

- Test on Medusa 2.12.3

## 0.3.11

### Patch Changes

- Test on Medusa 2.12.2

## 0.3.10

### Patch Changes

- Test on Medusa 2.11.3

## 0.3.9

### Patch Changes

- Test on Medusa 2.11.2

## 0.3.8

### Patch Changes

- Test on Medusa 2.11.1

## 0.3.7

### Patch Changes

- Move docs to Gorgo documentation docs.gorgojs.com

## 0.3.6

### Patch Changes

- Test on Medusa 2.10.3

## 0.3.5

### Patch Changes

- Fix ru readme

## 0.3.4

### Patch Changes

- Test on Medusa 2.10.2

## 0.3.3

### Patch Changes

- Improve readme

## 0.3.2

### Patch Changes

- Add Russian readme

## 0.3.1

### Patch Changes

- Test on Medusa 2.10.1

## 0.3.0

### Minor Changes

- Added support for partial refund receipts compliant with Federal Law No. 54

## 0.2.3

### Patch Changes

- Update Telegram links

## 0.2.2

### Patch Changes

- Improve readme

## 0.2.1

### Patch Changes

- Test on Medusa 2.9.0

## 0.2.0

### Minor Changes

- Add receipt generation compliant with Federal Law No. 54

## 0.1.8

### Patch Changes

- Improve and refactor

## 0.1.7

### Patch Changes

- Update Medusa latest version

## 0.1.6

### Patch Changes

- Release payment-robokassa and rename monorepo

## 0.1.5

### Patch Changes

- Test on Medusa latest

## 0.1.4

### Patch Changes

- Fix typo in readme

## 0.1.3

### Patch Changes

- Fix typo in readme

## 0.1.2

### Documentation

- Update docs by [@gorgohead](https://github.com/gorgohead) in [`26da19d`](https://github.com/gorgojs/medusa-integrations/commit/26da19daf9d49c08d5faf1fa727f19924d1d024b)

### Other Changes

- Test on latest Medusa and update

## 0.1.0

- Initial release 🎉
- Added TKassa payment plugin integration for Medusa
- Supports standard payment flow, refunds, webhooks, etc.
