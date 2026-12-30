<h1 align="center">
Feed Module for Medusa
</h1>

<p align="center">
  <a href="https://docs.gorgojs.com/medusa-modules/feed">Documentation</a>
  <br/>
  A Medusa module that generates product feeds for marketplaces, CRMs and ad platforms on a schedule and serves each one by a public link.
</p>

<br/>

<p align="center">
  <a href="https://medusajs.com">
    <img src="https://img.shields.io/badge/Medusa-^2.23.0-blue?logo=medusa" alt="Medusa" />
  </a>
  <a href="https://github.com/gorgojs/medusa-integrations/actions/workflows/update-medusa-version.yml">
    <img src="https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/gorgojs/medusa-integrations/main/.badges/medusa-feed.json&logo=checkmarx" alt="Medusa" />
  </a>
  <a href="https://www.npmjs.com/package/@gorgo/medusa-feed">
    <img src="https://img.shields.io/npm/v/@gorgo/medusa-feed.svg?logo=npm&label=npm" alt="npm version" />
  </a>
</p>

<p align="center">
  <a href="https://t.me/gorgojs_chat">
    <img src="https://img.shields.io/badge/Telegram-Support_Chat-0088cc?logo=telegram&style=social" alt="Support Chat on Telegram" />
  </a>
</p>

<p align="center">
  <a href="https://t.me/medusajs_chat">
    <img src="https://img.shields.io/badge/Telegram-Medusa.js_Dev_Community_Chat-0088cc?logo=telegram&style=social" alt="Medusa.js Chat on Telegram" />
  </a>
</p>

## What Is the Feed Module

The Feed Module does the part every product feed has in common. It reads the catalog, runs on a schedule, stores the file and serves it by a link. A feed provider adds a format, for example [ICML for RetailCRM](https://www.npmjs.com/package/@gorgo/medusa-feed-retailcrm), and describes its settings.

## Features

- **Scheduled and Manual Generation:** The module generates each active feed again on its own interval, and on demand with **Launch now**.
- **A Link That Stays the Same:** Each feed is served at `/feeds/<feed ID>/<file name>`, and the link doesn't change when the file is generated again.
- **Large Catalogs:** The module reads the catalog 100 products at a time and streams the file to the File Module, so it never holds all products or the whole file in memory.
- **Safe Regeneration:** A failed run keeps the previous file, records the error on the feed and tries again on the feed's schedule.
- **Admin UI:** Create and manage feeds in Medusa Admin under **Settings → Feeds**. The settings form is built from the provider's descriptor.
- **Works With the Integration Module:** A feed can take its settings from the [Integration Module](https://docs.gorgojs.com/medusa-modules/integration) and appear in **Settings → Integrations** next to your other integrations. The Integration Module is optional.
- **Items Hook:** The `setItems` workflow hook lets your project change the items before the module writes them.

## 💬  Support & Community

Got questions or ideas? Join the Telegram support chat [@gorgojs_chat](https://t.me/gorgojs_chat)

Connect with other Medusa developers on Telegram [@medusajs_chat](https://t.me/medusajs_chat)

The [Maintenance](https://docs.gorgojs.com/resources/maintenance) page explains how we test, update and fix the module.

## Requirements

- Medusa v2.23.0 or later
- Node.js v22.23.4 or later (22.x), v24.22.1 or later (24.x), or v26.12.1 or later

## Installation

Install the module together with a feed provider, for example RetailCRM:

```bash
yarn add @gorgo/medusa-feed @gorgo/medusa-feed-retailcrm
# or
npm install @gorgo/medusa-feed @gorgo/medusa-feed-retailcrm
```

## Configuration

Register the module in `medusa-config.ts` with the provider. The provider's package is registered as a plugin too, so the Admin gets the translations of its settings.

```ts
module.exports = defineConfig({
  plugins: [
    {
      resolve: "@gorgo/medusa-feed",
      options: {
        providers: [
          {
            resolve: "@gorgo/medusa-feed-retailcrm/providers/feed-retailcrm",
            id: "default",
            options: {},
          },
        ],
      },
    },
    {
      resolve: "@gorgo/medusa-feed-retailcrm",
      options: {},
    },
  ],
})
```

Then run the migrations with `npx medusa db:migrate`, restart the server and create a feed in Medusa Admin under **Settings → Feeds**. A new feed is inactive. Fill in its settings, then edit the feed and turn on **Active** so the module generates it on schedule.

The module writes the files through Medusa's File Module. In production, register the file provider you use, such as S3.

### Set Up a Feed in the Integration Module

To keep a feed's settings with your other integrations, register the provider in both modules and set `options.id` of the feed to the `id` of the integration:

```ts
module.exports = defineConfig({
  plugins: [
    {
      resolve: "@gorgo/medusa-integration",
      options: {
        encryptionKey: process.env.INTEGRATION_ENCRYPTION_KEY,
        providers: [
          {
            resolve: "@gorgo/medusa-feed-retailcrm/providers/integration-retailcrm-feed",
            id: "retailcrm-1",
            options: {},
          },
        ],
      },
    },
    {
      resolve: "@gorgo/medusa-feed",
      options: {
        providers: [
          {
            resolve: "@gorgo/medusa-feed-retailcrm/providers/feed-retailcrm",
            id: "default",
            options: { id: "retailcrm-1" }, // the id of the integration above
          },
        ],
      },
    },
    {
      resolve: "@gorgo/medusa-feed-retailcrm",
      options: {},
    },
  ],
})
```

The feed's settings, file name, schedule and on/off switch are then in **Settings → Integrations**. The module creates the feed within a minute after you save the integration, stops generating it when you disable the integration and deletes it with its file when you delete the integration.

### Upgrade From the Yandex Plugin

The module uses the same `feed` table as `@gorgo/medusa-feed-yandex` 0.4.0 and earlier, so the two can't be installed side by side. The migration keeps the existing feeds and their files, and the links you gave out still open. The module doesn't generate these feeds again until you register a Yandex provider for it.

To go back to the plugin, remove `providers` from the module's options and run `npx medusa db:rollback feed` before you uninstall the module. Don't run the command with providers registered, because Medusa then reverts one more migration for each provider and deletes the `feed` table with your feeds.

## Change Items Before They Are Written

The `setItems` hook runs once per page of products, for every format, so check `identifier` first. Return the items to write in place of the ones the module built:

```ts
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import { buildFeedItemsWorkflow } from "@gorgo/medusa-feed/workflows"
import type { IcmlOffer } from "@gorgo/medusa-feed-retailcrm/types"

buildFeedItemsWorkflow.hooks.setItems(async ({ identifier, items }) => {
  if (identifier !== "retailcrm-feed") {
    return new StepResponse({ items })
  }

  return new StepResponse({
    items: (items as IcmlOffer[]).map((offer) => ({ ...offer, vatRate: "20" })),
  })
})
```

## License

Licensed under the [MIT License](LICENSE).
