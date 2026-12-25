# @gorgo/medusa-fulfillment-apiship

## 2.4.0

### Features

- require medusa 2.24.0 by [@KaneFlak](https://github.com/KaneFlak) in [#575](https://github.com/gorgojs/medusa-integrations/pull/575) ([`3f0ab4e`](https://github.com/gorgojs/medusa-integrations/commit/3f0ab4ea89e6dafcb2202baa0b03bfe76fec5063))

### Bug Fixes

- cache apiship responses through the caching module by [@KaneFlak](https://github.com/KaneFlak) in [#575](https://github.com/gorgojs/medusa-integrations/pull/575) ([`7147f5d`](https://github.com/gorgojs/medusa-integrations/commit/7147f5da7d2f887300d3c4312c03f941b4de419b))

## 2.3.0

### Features

- require medusa 2.23 and build the admin on react 19 by [@ttokyose](https://github.com/ttokyose) in [`9cf243c`](https://github.com/gorgojs/medusa-integrations/commit/9cf243c5f0dc0f3fb5666b4c10d9c0b4a69635c6)

### Documentation

- point the demo video at the latest cut by [@gorgohead](https://github.com/gorgohead) in [`b5b9dfc`](https://github.com/gorgojs/medusa-integrations/commit/b5b9dfcc13abd056dc480ae84470e73c7ef591b4)

- link the plugin page in the gorgo catalog from the readme by [@gorgohead](https://github.com/gorgohead) in [`fe0744f`](https://github.com/gorgojs/medusa-integrations/commit/fe0744f0fd4f6d3c31bf8a5a584cfbf6a5384263)

## 2.2.0

### Highlights

- **Upgrade to Integration Module 2.0.** This release requires [`@gorgo/medusa-integration`](https://www.npmjs.com/package/@gorgo/medusa-integration) 2.x, which needs Medusa v2.21.0 or later. Update both packages in one step, `yarn add @gorgo/medusa-integration@^2.0.0 @gorgo/medusa-fulfillment-apiship@^2.2.0`, then run `npx medusa db:migrate`, which adds the change history and moves the settings of a registration without an `id` to the key of the instance `default`, and restart the server. The plugin's settings and the storefront integration keep working as they are. The [upgrade guide](https://docs.gorgojs.com/medusa-modules/integration/changelog) of the module lists what to check in your own code.
- **Change history of the settings.** The Integration Module records who changed which ApiShip settings and when, with the value before and after. Secrets stay out of it. The **Change History** section of the integration's page shows the five latest changes, and the **Change History** page under **Settings → Integrations** lists every change, with a search and filters by integration, event, author, and date.
- **Search by name.** The **Integrations** page finds the integration by its name in the interface language, not only by its identifier.
- **Everything else in 2.0.** Metadata and a **JSON** section on the integration's page, secrets stored with a format version, startup warnings for provider authors, the renamed `AbstractIntegrationProviderService`, and the rewritten documentation are in the [module's changelog](https://docs.gorgojs.com/medusa-modules/integration/changelog).

### Features

- move the admin translations to the gorgo namespace by [@KaneFlak](https://github.com/KaneFlak) in [`8098d63`](https://github.com/gorgojs/medusa-integrations/commit/8098d63a6b4c516df11ecb7ff48fcb304bebae85)

### Bug Fixes

- register the integration widget in the declared zone by [@KaneFlak](https://github.com/KaneFlak) in [`b456cad`](https://github.com/gorgojs/medusa-integrations/commit/b456cad0b90e3f0b5dbb4ae788dca2b207d91a93)

### Documentation

- improve wording in the docs and readme by [@gorgohead](https://github.com/gorgohead) in [`f5cf95a`](https://github.com/gorgojs/medusa-integrations/commit/f5cf95a0fa34713b6902ea3a2379c86ace47337c)

### Dependencies

- Updated dependencies:
  - @gorgo/medusa-integration@2.0.0

## 2.1.5

### Bug Fixes

- declare the mit license in package.json by [@ttokyose](https://github.com/ttokyose) in [#521](https://github.com/gorgojs/medusa-integrations/pull/521) ([`a22d0df`](https://github.com/gorgojs/medusa-integrations/commit/a22d0df10500e14ed599b7b8adc6fc990fc24253))

### Documentation

- show the medusa-config registration in the readme by [@ttokyose](https://github.com/ttokyose) in [#521](https://github.com/gorgojs/medusa-integrations/pull/521) ([`598245d`](https://github.com/gorgojs/medusa-integrations/commit/598245ddd374177258ba9283baa0ba70222f9620))

## 2.1.4

### Documentation

- link the maintenance page from the readme by [@gorgohead](https://github.com/gorgohead) in [`2fb0875`](https://github.com/gorgojs/medusa-integrations/commit/2fb08758227db11067eca108c387e67863cb8f24)

## 2.1.3

### Bug Fixes

- require node.js 22.23.4, 24.22.1, 26.12.1 or later by [@gorgohead](https://github.com/gorgohead) in [#514](https://github.com/gorgojs/medusa-integrations/pull/514) ([`9402e4a`](https://github.com/gorgojs/medusa-integrations/commit/9402e4a7199405fbf1ad82ad5aeae871abee68db))

### Dependencies

- Updated dependencies:
  - @gorgo/telemetry@1.4.1

## 2.1.2

### Documentation

- point the demo video at its versioned file by [@gorgohead](https://github.com/gorgohead) in [`ce6e2cb`](https://github.com/gorgojs/medusa-integrations/commit/ce6e2cbb389577f2c6e91a50372a0f617a6fc76b)

## 2.1.1

### Documentation

- update the demo video posters to the frame with the pickup point photos by [@ttokyose](https://github.com/ttokyose) in [#507](https://github.com/gorgojs/medusa-integrations/pull/507) ([`3833663`](https://github.com/gorgojs/medusa-integrations/commit/383366389fbd4d49a04311e4e14a23fb11bb7a2c))

- update the demo video posters to the st petersburg cut by [@ttokyose](https://github.com/ttokyose) in [#507](https://github.com/gorgojs/medusa-integrations/pull/507) ([`04526c8`](https://github.com/gorgojs/medusa-integrations/commit/04526c81fe8315169b4b503797a5ce348243d1fb))

- update the demo video posters in the docs and the readme by [@ttokyose](https://github.com/ttokyose) in [#507](https://github.com/gorgojs/medusa-integrations/pull/507) ([`c9108b8`](https://github.com/gorgojs/medusa-integrations/commit/c9108b83d3afd95a5acae7ffa9037d761c34610c))

## 2.1.0

### Features

- return provider icons from the providers routes by [@ttokyose](https://github.com/ttokyose) in [#501](https://github.com/gorgojs/medusa-integrations/pull/501) ([`00d57b3`](https://github.com/gorgojs/medusa-integrations/commit/00d57b31fa03eed8fac8ea820078e0fb337d81ad))

- return the pickup points together with the calculation by [@ttokyose](https://github.com/ttokyose) in [#501](https://github.com/gorgojs/medusa-integrations/pull/501) ([`af92736`](https://github.com/gorgojs/medusa-integrations/commit/af927360cd490dac7add7b348da8167467974663))

- improve ui styles by [@ttokyose](https://github.com/ttokyose) in [#501](https://github.com/gorgojs/medusa-integrations/pull/501) ([`71da04d`](https://github.com/gorgojs/medusa-integrations/commit/71da04d78586753638a851987ae5264afe61e3de))

- add connection to example seed by [@ttokyose](https://github.com/ttokyose) in [#501](https://github.com/gorgojs/medusa-integrations/pull/501) ([`b163246`](https://github.com/gorgojs/medusa-integrations/commit/b1632465381aea95d568e50302ec32b2c139ddab))

- show provider icons in the admin by [@ttokyose](https://github.com/ttokyose) in [#501](https://github.com/gorgojs/medusa-integrations/pull/501) ([`2212928`](https://github.com/gorgojs/medusa-integrations/commit/2212928f14ab750a7068ba0385649bd88fdb2a9b))

### Bug Fixes

- remove a shipping method only from the cart it belongs to by [@ttokyose](https://github.com/ttokyose) in [#501](https://github.com/gorgojs/medusa-integrations/pull/501) ([`efdbc33`](https://github.com/gorgojs/medusa-integrations/commit/efdbc33ea736e4958effde786426172ce6c73238))

- price and check the tariff entry that serves the chosen pickup point by [@ttokyose](https://github.com/ttokyose) in [#501](https://github.com/gorgojs/medusa-integrations/pull/501) ([`355b65f`](https://github.com/gorgojs/medusa-integrations/commit/355b65f5d2027cbea7c6780957e2a3f3085a767d))

- price the chosen tariff and check its pickup point on the server by [@ttokyose](https://github.com/ttokyose) in [#501](https://github.com/gorgojs/medusa-integrations/pull/501) ([`e299a5b`](https://github.com/gorgojs/medusa-integrations/commit/e299a5ba01edd0214cb281a1869e5b5fed9ae2b0))

- improve connection loading by [@ttokyose](https://github.com/ttokyose) in [#501](https://github.com/gorgojs/medusa-integrations/pull/501) ([`278254e`](https://github.com/gorgojs/medusa-integrations/commit/278254e547e7d76809a29f648c68027d80cdc7a6))

### Documentation

- update the readme features and requirements by [@ttokyose](https://github.com/ttokyose) in [#501](https://github.com/gorgojs/medusa-integrations/pull/501) ([`2482b76`](https://github.com/gorgojs/medusa-integrations/commit/2482b76e7781409ed4d9b9b998cf19c116983ef0))

- replace the demo video in the docs and the readme by [@ttokyose](https://github.com/ttokyose) in [#501](https://github.com/gorgojs/medusa-integrations/pull/501) ([`7432b29`](https://github.com/gorgojs/medusa-integrations/commit/7432b292c5ae0dbecfc45865bea8f36ce3cebdac))

## 2.0.2

### Documentation

- point the demo videos at their new addresses by [@gorgohead](https://github.com/gorgohead) in [`9a44e5b`](https://github.com/gorgojs/medusa-integrations/commit/9a44e5b4b3de0926ab7daaa0f8c7c275b506c532)

## 2.0.1

### Documentation

- add a text link to the demo video in the readme by [@gorgohead](https://github.com/gorgohead) in [`ed90bed`](https://github.com/gorgojs/medusa-integrations/commit/ed90bedcaa2fcf777b6bc5c91df06e8cc9e04440)

## 2.0.0

### Highlights

- **Migrated to the Integration Module.** ApiShip is now configured in the Admin under **Settings → Integrations**, powered by the new [`@gorgo/medusa-integration`](https://www.npmjs.com/package/@gorgo/medusa-integration) module. Credentials are no longer read from `medusa-config` and env — a store admin fills in the settings form, secrets are encrypted at rest (AES-256-GCM), and the provider resolves the validated, decrypted config at runtime. No code edits and no redeploys to change settings.

- **Shaped by feedback from stores running the plugin.** This release collects a long list of features and bug fixes that came from real ApiShip installations, across the Admin forms, tariff handling, the fulfillment flow and logging. Most of them are tracked in [#425](https://github.com/gorgojs/medusa-integrations/issues/425), the feedback a community developer sent after running the plugin with CDEK, Yandex Delivery and Russian Post.

### Features

- improve tarrifs combobox and forms by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`e31242c`](https://github.com/gorgojs/medusa-integrations/commit/e31242ce7f449161eeaaf3bc18df8fe4614b71a8))

- add switch-box to forms by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`ecdbffc`](https://github.com/gorgojs/medusa-integrations/commit/ecdbffc477d0a18e71291300a5c5acfc2ea25987))

- add retrieving documents in the background by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`19a0e97`](https://github.com/gorgojs/medusa-integrations/commit/19a0e97865489c0699481f55879c5792381dd696))

- enhance API call logging with request and response details by [@gorgohead](https://github.com/gorgohead) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`5ec2158`](https://github.com/gorgojs/medusa-integrations/commit/5ec215899188ea36f584ce096f0c7275f2643673))

- improve sync shipment documents by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`cb6212c`](https://github.com/gorgojs/medusa-integrations/commit/cb6212c298e376d59793245d34eac3849580a21c))

- add sender company setting by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`bafabd3`](https://github.com/gorgojs/medusa-integrations/commit/bafabd3ce7df9b3c4acfe1fec2f282c642b52ada))

- improve retry button by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`22eaba8`](https://github.com/gorgojs/medusa-integrations/commit/22eaba8cceac2ac9830e1a2a7b18899cd06edc3f))

### Bug Fixes

- improve translations by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`c235309`](https://github.com/gorgojs/medusa-integrations/commit/c235309f63240835bcece63ab8874ec00a4839a9))

- uppercase stock location country code in ApiShip requests by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`a041a61`](https://github.com/gorgojs/medusa-integrations/commit/a041a61321f1a5cdd082d7950378c2acdd652b06))

- fix tariffs table cell by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`093f235`](https://github.com/gorgojs/medusa-integrations/commit/093f2353ee54b6149bdf9cbc27f3149c89cefbd1))

- forbid multiple enabled connections for the same service and stock location by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`1b95d94`](https://github.com/gorgojs/medusa-integrations/commit/1b95d94602612f90d954eccc585c588fe5b17d57))

- add convenient way to set rate limits by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`1e1652c`](https://github.com/gorgojs/medusa-integrations/commit/1e1652c26eacb5e504ab0043f024ed809580a8f4))

- optimize long processing by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`a380b2e`](https://github.com/gorgojs/medusa-integrations/commit/a380b2e0ae599ea0d12a10fd64baee593c96614e))

- fix different services and handover methods require different points by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`1b0f2ea`](https://github.com/gorgojs/medusa-integrations/commit/1b0f2ea0fda457859fff767998c1d984595e6151))

- fix the required drop-off point by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`f142ea3`](https://github.com/gorgojs/medusa-integrations/commit/f142ea3db2a0b974a99791b1df6a02dbdaaceebe))

- fix the list of drop-off points stopped loading by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`48c4a56`](https://github.com/gorgojs/medusa-integrations/commit/48c4a5682343ab68d50b861a04f21a499b4e9238))

- add waitForLabel option to skip label polling during fulfillment creation by [@gorgohead](https://github.com/gorgohead) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`d920d02`](https://github.com/gorgojs/medusa-integrations/commit/d920d0217d1deb42258a67eb888158f90c57f1f5))

### Documentation

- update apiship docs to new major by [@gorgohead](https://github.com/gorgohead) in [`4363f68`](https://github.com/gorgojs/medusa-integrations/commit/4363f6875fbd015703ed8601247c44e57de692a0)

### Tests

- uppercase stock location country code in ApiShip requests by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`6dc748a`](https://github.com/gorgojs/medusa-integrations/commit/6dc748a06d50a9fd3f402c52d9eae6789687a38f))

- improve stock location test by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`d200ec6`](https://github.com/gorgojs/medusa-integrations/commit/d200ec6ba9eaff07daa7a6b2b2489d41430929d6))

- add tariffs tests by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`8d24f13`](https://github.com/gorgojs/medusa-integrations/commit/8d24f13ffd17ba6cb4726e359fdbb776b70f2152))

- add shipment documents test by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`b3c1db9`](https://github.com/gorgojs/medusa-integrations/commit/b3c1db9312c82d3bd2f85aa6902a415aa2ed6607))

- improve create fulfillment test by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`3a92c6b`](https://github.com/gorgojs/medusa-integrations/commit/3a92c6b35139c48ac77d47c03079a7274b6c2299))

- improve stock locations tests by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`dc49b3e`](https://github.com/gorgojs/medusa-integrations/commit/dc49b3e66d4b8b2abc7f16a92a848c91c1687c86))

- improve tests by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`bc22c9e`](https://github.com/gorgojs/medusa-integrations/commit/bc22c9e383cf8aa5ce894d2940f628c16bd3264d))

- improve shipment documents tests by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`529c6fe`](https://github.com/gorgojs/medusa-integrations/commit/529c6fe61b8d467450a51d1f866b9f459acebf80))

- add sender company tests by [@ca11ba](https://github.com/ca11ba) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`985a3aa`](https://github.com/gorgojs/medusa-integrations/commit/985a3aad140ee461af6e6b6cdfa10514f74a991c))

### Chores

- release major by [@gorgohead](https://github.com/gorgohead) in [#493](https://github.com/gorgojs/medusa-integrations/pull/493) ([`cac33f9`](https://github.com/gorgojs/medusa-integrations/commit/cac33f9e105be6e35ade296c35e3c9414217f4bc))

## 1.0.1

### Tests

- fix get-cheapest-tarrif by [@ca11ba](https://github.com/ca11ba) in [#353](https://github.com/gorgojs/medusa-integrations/pull/353) ([`62dc3dd`](https://github.com/gorgojs/medusa-integrations/commit/62dc3dd907a9720f232f8321971b98bf65caa47a))

## 1.0.0

### Highlights

- Stable release. The ApiShip integration is production-proven - running on multiple live stores for over 5 months. No breaking changes vs v0.5.13. by [@gorgohead](https://github.com/gorgohead) in [#349](https://github.com/gorgojs/medusa-integrations/pull/349) ([`ad61509`](https://github.com/gorgojs/medusa-integrations/commit/ad61509c65c9cbb87f83a23e83dd86fc49c81e2b))

### Documentation

- improve readmes by [@ca11ba](https://github.com/ca11ba) in [#346](https://github.com/gorgojs/medusa-integrations/pull/346) ([`3747b1a`](https://github.com/gorgojs/medusa-integrations/commit/3747b1a7a3f3ea399a88732c5def5e6ec6fbdcdc))

### Tests

- add tests for apiship by [@ca11ba](https://github.com/ca11ba) in [#346](https://github.com/gorgojs/medusa-integrations/pull/346) ([`2f56da4`](https://github.com/gorgojs/medusa-integrations/commit/2f56da4517c341c9da091d1dd558e3d1767bee5f))

## 0.5.13

### Chores

- upgrade Medusa versions and fix dependencies by [@gorgohead](https://github.com/gorgohead) in [`72fe8cf`](https://github.com/gorgojs/medusa-integrations/commit/72fe8cf32261cd3e44170bd64238587eebb43b2f)

## 0.5.12

### Documentation

- minor fix readme by [@gorgohead](https://github.com/gorgohead) in [#325](https://github.com/gorgojs/medusa-integrations/pull/325) ([`31712e3`](https://github.com/gorgojs/medusa-integrations/commit/31712e33031bf78c5de26e0fd9e953023cedeec5))

## 0.5.11

### Documentation

- minor improve readmes and docs by [@gorgohead](https://github.com/gorgohead) in [#326](https://github.com/gorgojs/medusa-integrations/pull/326) ([`a6dbd74`](https://github.com/gorgojs/medusa-integrations/commit/a6dbd74d0978e4a61a483a6f896efc07766735c4))

## 0.5.10

### Documentation

- change link in doc pages by [@ttokyose](https://github.com/ttokyose) in [#320](https://github.com/gorgojs/medusa-integrations/pull/320) ([`1ff8ae9`](https://github.com/gorgojs/medusa-integrations/commit/1ff8ae9e3f72a3002ca3cb122cce641f11f77edc))

## 0.5.9

### Documentation

- change chat link by [@gorgohead](https://github.com/gorgohead) in [`7908c47`](https://github.com/gorgojs/medusa-integrations/commit/7908c470f04d7e9b388ed134e4b6df90f42f6cae)

## 0.5.8

### Bug Fixes

- add badjes to main, fix readmes, change scripts by [@Ghost1863](https://github.com/Ghost1863) in [#308](https://github.com/gorgojs/medusa-integrations/pull/308) ([`356bca7`](https://github.com/gorgojs/medusa-integrations/commit/356bca788e7ca8a59f65c0bef0c31ac68ca4f3c3))

## 0.5.7

### Bug Fixes

- remove apiship model and options by [@ttokyose](https://github.com/ttokyose) in [#271](https://github.com/gorgojs/medusa-integrations/pull/271) ([`7bb54f7`](https://github.com/gorgojs/medusa-integrations/commit/7bb54f7e4c3ae629e2370fbe725aed7dc7939ee8))

## 0.5.6

### Documentation

- test on Medusa v2.15.3 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#265](https://github.com/gorgojs/medusa-integrations/pull/265) ([`d2cd44a`](https://github.com/gorgojs/medusa-integrations/commit/d2cd44a3fbe4fa1db50b6c63a9bc4683a48de459))

## 0.5.5

### Bug Fixes

- make the connection name optional by [@ttokyose](https://github.com/ttokyose) in [#257](https://github.com/gorgojs/medusa-integrations/pull/257) ([`3e9c650`](https://github.com/gorgojs/medusa-integrations/commit/3e9c6503eeaf937835b6ca67e0d40a8c24af8f3d))

## 0.5.4

### Documentation

- add plugins logo by [@ttokyose](https://github.com/ttokyose) in [#253](https://github.com/gorgojs/medusa-integrations/pull/253) ([`98e79cd`](https://github.com/gorgojs/medusa-integrations/commit/98e79cd66117c0be832c4cafa265d2653d1754cc))

## 0.5.3

### Chores

- align telemetry by [@gorgohead](https://github.com/gorgohead) in [`6586436`](https://github.com/gorgojs/medusa-integrations/commit/65864366a1e75568cd70f4674e73789f30f527fa)

## 0.5.2

### Documentation

- test on Medusa v2.15.2 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#248](https://github.com/gorgojs/medusa-integrations/pull/248) ([`44351ab`](https://github.com/gorgojs/medusa-integrations/commit/44351abcafb01ffa8f2c9e08fc98f3c359444b8d))

- test on Medusa v2.15.1 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#244](https://github.com/gorgojs/medusa-integrations/pull/244) ([`eefd1db`](https://github.com/gorgojs/medusa-integrations/commit/eefd1dbb0762f0e6bb9b5916386a26ef8d3a266c))

## 0.5.1

### Documentation

- test on Medusa v2.14.2 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#239](https://github.com/gorgojs/medusa-integrations/pull/239) ([`bcd8eaf`](https://github.com/gorgojs/medusa-integrations/commit/bcd8eafeed495dbb752840322fafe9be84a8fd57))

## 0.5.0

### Features

- improve naming and requests by [@gorgohead](https://github.com/gorgohead) in [#236](https://github.com/gorgojs/medusa-integrations/pull/236) ([`a58f4e5`](https://github.com/gorgojs/medusa-integrations/commit/a58f4e5b57fcc450558c622fe823065aaca1dead))

## 0.4.4

### Documentation

- test on Medusa v2.14.1 and update readme by [@gorgo-app](https://github.com/apps/gorgo-app) in [#230](https://github.com/gorgojs/medusa-integrations/pull/230) ([`433f939`](https://github.com/gorgojs/medusa-integrations/commit/433f9399809b19b43ac5386a41674f78e99db264))

## 0.4.3

### Documentation

- improve readme by [@gorgohead](https://github.com/gorgohead) in [#212](https://github.com/gorgojs/medusa-integrations/pull/212) ([`7232152`](https://github.com/gorgojs/medusa-integrations/commit/7232152af5fcdcf57bc6ca53ade54327e55ee605))

## 0.4.2

### Documentation

- improve readme by [@gorgohead](https://github.com/gorgohead) in [#196](https://github.com/gorgojs/medusa-integrations/pull/196) ([`0bd3966`](https://github.com/gorgojs/medusa-integrations/commit/0bd39665e47946f2d8c0968d27b8ff92064113d2))

## 0.4.1

### Patch Changes

- Update docs

## 0.4.0

### Features

- add apiship readme demo video ([#190](https://github.com/gorgojs/medusa-integrations/issues/190)) by [@gorgohead](https://github.com/gorgohead) in [#190](https://github.com/gorgojs/medusa-integrations/pull/190) ([`eab0baf`](https://github.com/gorgojs/medusa-integrations/commit/eab0baf75e03aedc86df178ee354403058a30547))

## 0.3.1

### Bug Fixes

- improve UI texts by [@gorgohead](https://github.com/gorgohead) in [`deef5f7`](https://github.com/gorgojs/medusa-integrations/commit/deef5f72f36a835bbf766dbf3b6b5dcece9db4a8)

## 0.3.0

### Features

- feat: manage all ApiShip settings in Medusa Admin by [@ttokyose](https://github.com/ttokyose) in [#182](https://github.com/gorgojs/medusa-integrations/pull/182) ([`8463123`](https://github.com/gorgojs/medusa-integrations/commit/84631238073bf5803cab1f7c29a1681c1ab496db))

## 0.2.4

### Patch Changes

- Test on Medusa 2.13.4

## 0.2.3

### Patch Changes

- Improve storefront integration

## 0.2.2

### Patch Changes

- Test on Medusa 2.13.1

## 0.2.1

### Patch Changes

- Fix package description

## 0.2.0

### Minor Changes

- Update OpenAPI schema and docs

## 0.1.1

### Patch Changes

- Fix keywords

## 0.1.0

- Initial release 🎉
- Added ApiShip fulfillment provider for Medusa
