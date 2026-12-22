# @gorgo/medusa-event-log

## 0.1.5

### Bug Fixes

- keep the event drawer tabs clear of the first heading by [@PoSayDone](https://github.com/PoSayDone) in [#565](https://github.com/gorgojs/medusa-integrations/pull/565) ([`e704d00`](https://github.com/gorgojs/medusa-integrations/commit/e704d00b8fa73dd031a2ee3d41979236507fee8b))

## 0.1.4

### Bug Fixes

- draw license and storage notices on the neutral plate like a medusa alert by [@gorgohead](https://github.com/gorgohead) in [`30fce83`](https://github.com/gorgojs/medusa-integrations/commit/30fce837f32f6b847b07bdde81c734d7c09ba9a4)

- send the backend host to gorgo logs instead of the environment by [@PoSayDone](https://github.com/PoSayDone) in [`9f845d6`](https://github.com/gorgojs/medusa-integrations/commit/9f845d63c9e120ffbedcb33b0e667dc32d0c8acd)

- send the key action to the cabinet's /key instead of /tokens by [@gorgohead](https://github.com/gorgohead) in [`529b05e`](https://github.com/gorgojs/medusa-integrations/commit/529b05eb5e968bf5a6153666f2622535b77e2ea2)

- link the quota notice to the project page and name the spend cap by [@gorgohead](https://github.com/gorgohead) in [`6b282cc`](https://github.com/gorgojs/medusa-integrations/commit/6b282cc6970d4b0bbbc517b237c687583eed6d05)

### Dependencies

- Updated dependencies:
  - @gorgo/license@1.2.1

## 0.1.3

### Bug Fixes

- stop masking emails and phone numbers in events by [@gorgohead](https://github.com/gorgohead) in [`0cf10d0`](https://github.com/gorgojs/medusa-integrations/commit/0cf10d06383c23dabb5f6a6713194f4f758d8132)

- translate the admin into every language of medusa admin by [@gorgohead](https://github.com/gorgohead) in [`ffe2d17`](https://github.com/gorgojs/medusa-integrations/commit/ffe2d178b4b439e232122c8f212fc8c10ee35c52)

## 0.1.2

### Bug Fixes

- take react-i18next, react-query, the js sdk and react from the project as peer dependencies by [@gorgohead](https://github.com/gorgohead) in [`d2d2d89`](https://github.com/gorgojs/medusa-integrations/commit/d2d2d89e8f7e9a1a2e0af6cffaffa59393df465b)

## 0.1.1

### Bug Fixes

- say when the storage of some sources is used up by [@PoSayDone](https://github.com/PoSayDone) in [`48a1899`](https://github.com/gorgojs/medusa-integrations/commit/48a18993a95aed33631820a8a5c23142b9557c7c)

### Refactoring

- drop await before event writer calls by [@PoSayDone](https://github.com/PoSayDone) in [#556](https://github.com/gorgojs/medusa-integrations/pull/556) ([`0865695`](https://github.com/gorgojs/medusa-integrations/commit/08656953249411836ad74274927467520db9b4ec))

### Dependencies

- Updated dependencies:
  - @gorgo/license@1.2.0
  - @gorgo/event-logger@0.1.1
