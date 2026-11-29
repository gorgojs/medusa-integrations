<p align="center">
  <a href="https://docs.gorgojs.com/medusa-integrations/yandex-yml-feed">
    <img alt="Medusa-Yandex Market logo" src="https://raw.githubusercontent.com/gorgojs/medusa-integrations/refs/heads/main/assets/yandex-medusa-logo.svg" width="270">
  </a>
</p>

<h1 align="center">
Yandex Market YML Feed Generator for Medusa
</h1>

<p align="center">
  <a href="https://docs.gorgojs.com/medusa-integrations/yandex-yml-feed">Documentation</a> |
  <a href="https://gorgojs.com/medusa/plugins/gorgo-medusa-feed-yandex">Catalog</a>
  <br/>
  A Medusa plugin that generates a product feed in <a href="https://yandex.com/support/direct/feeds/requirements-yml.html">YML (Yandex Market Language)</a> format.
  <br/>
  <a href="https://github.com/gorgojs/medusa-integrations/blob/HEAD/packages/providers/feed-yandex/README.ru.md">Читать README на русском ↗</a>
</p>

<br/>

<p align="center">
  <a href="https://medusajs.com">
    <img src="https://img.shields.io/badge/Medusa-^2.23.0-blue?logo=medusa" alt="Medusa" />
  </a>
  <a href="https://github.com/gorgojs/medusa-integrations/actions/workflows/update-medusa-version.yml">
    <img src="https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/gorgojs/medusa-integrations/main/.badges/medusa-feed-yandex.json&logo=checkmarx" alt="Medusa" />
  </a>
  <a href="https://www.npmjs.com/package/@gorgo/medusa-feed-yandex">
    <img src="https://img.shields.io/npm/v/@gorgo/medusa-feed-yandex.svg?logo=npm&label=npm" alt="npm version" />
  </a>
</p>

<p align="center">
  <a href="https://t.me/gorgojs_chat">
    <img src="https://img.shields.io/badge/Telegram-Support_Chat-0088cc?logo=telegram&style=social" alt="Telegram Support Chat" />
  </a>
</p>

<p align="center">
  <a href="https://t.me/medusajs_chat">
    <img src="https://img.shields.io/badge/Telegram-Medusa.js_Dev_Community_Chat-0088cc?logo=telegram&style=social" alt="Medusa.js Chat on Telegram" />
  </a>
</p>

## Plugin Features

- **YML Feed Export:** Generate product feeds in Yandex Market YML format.
- **Feed URL Access:** Easily retrieve feed URLs for integration with Yandex Market.
- **Admin UI:** Manage feeds directly from the Medusa Admin panel.
- **Scheduled Generation:** Automatic feed exports at configurable intervals.
- **Category Filtering:** Select specific product categories for export.
- **Manual Generation:** Trigger feed generation on demand.
- **File Module Integration:** Uses Medusa File Module with built-in provider support.

## What is YML

<a href="https://yandex.com/support/direct/feeds/requirements-yml.html" target="_blank">YML (Yandex Market Language)</a> is an XML-based format used by Yandex Market and Yandex Direct for product data feeds. It's the standard way to list your products on Yandex Market, one of the largest e-commerce marketplaces in Eastern Europe and Central Asia.

## 💬  Support & Community

Got questions or ideas about the plugin? Join the Telegram support chat — [@gorgojs_chat](https://t.me/gorgojs_chat)

Connect with other Medusa developers on Telegram — [@medusajs_chat](https://t.me/medusajs_chat)

The [Maintenance](https://docs.gorgojs.com/resources/maintenance) page explains how we test, update and fix the plugin.

## Requirements

- Medusa server v2.23.0 or later
- Node.js v22.23.4, v24.22.1, v26.12.1 or later

## Installation

```bash
yarn add @gorgo/medusa-feed-yandex
# or
npm install @gorgo/medusa-feed-yandex
```

## Configuration

Register the feed module and the plugin in `medusa-config.ts`. The plugin saves feed files through Medusa's File Module, here with the local file provider:

```ts
module.exports = defineConfig({
  modules: [
    {
      resolve: "@gorgo/medusa-feed-yandex/modules/feed",
    },
    {
      resolve: "@medusajs/medusa/file",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/file-local",
            id: "local",
            options: {
              upload_dir: "static",
              backend_url: "http://localhost:9000/static",
            },
          },
        ],
      },
    },
  ],
  plugins: [
    {
      resolve: "@gorgo/medusa-feed-yandex",
      options: {},
    },
  ],
})
```

Then restart the server and create a feed in Medusa Admin under **Settings → Feeds**.

## Documentation

The complete installation, configuration, and usage guide for this plugin is available on the [Gorgo documentation website](https://docs.gorgojs.com/medusa-integrations/yandex-yml-feed).

## License

Licensed under the [MIT License](LICENSE).
