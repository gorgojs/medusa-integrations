<p align="center">
  <a href="https://docs.gorgojs.com/medusa-integrations/retailcrm-icml-feed">
    <img alt="Medusa-RetailCRM logo" src="https://raw.githubusercontent.com/gorgojs/medusa-integrations/refs/heads/main/assets/retailcrm-medusa-logo.svg" width="270">
  </a>
</p>

<h1 align="center">
RetailCRM ICML Feed Generator for Medusa
</h1>

<p align="center">
  <a href="https://docs.gorgojs.com/medusa-integrations/retailcrm-icml-feed">Documentation</a> |
  <a href="https://gorgojs.com/medusa/plugins/gorgo-medusa-feed-retailcrm">Catalog</a>
  <br/>
  A Feed Module provider that exports the catalog of a sales channel to an <a href="https://docs.retailcrm.ru/developers/modules/icml/">ICML</a> file that RetailCRM loads its products from.
  <br/>
  <a href="https://github.com/gorgojs/medusa-integrations/blob/HEAD/packages/providers/feed-retailcrm/README.ru.md">Читать README на русском ↗</a>
</p>

<br/>

<p align="center">
  <a href="https://medusajs.com">
    <img src="https://img.shields.io/badge/Medusa-^2.23.0-blue?logo=medusa" alt="Medusa" />
  </a>
  <a href="https://github.com/gorgojs/medusa-integrations/actions/workflows/update-medusa-version.yml">
    <img src="https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/gorgojs/medusa-integrations/main/.badges/medusa-feed-retailcrm.json&logo=checkmarx" alt="Medusa" />
  </a>
  <a href="https://www.npmjs.com/package/@gorgo/medusa-feed-retailcrm">
    <img src="https://img.shields.io/npm/v/@gorgo/medusa-feed-retailcrm.svg?logo=npm&label=npm" alt="npm version" />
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

- **ICML Catalog File:** One offer per product variant, with its price, stock, pictures, options, SKU, barcode, weight and dimensions.
- **Orders Bound to Offers:** An offer's ID is the ID of its variant. An order item that reaches RetailCRM with the variant ID as the offer's external ID binds to the offer from the feed.
- **One Sales Channel per Feed:** A feed exports the products of one sales channel, with prices in the currency you choose and the stock available to that channel.
- **Values RetailCRM Accepts:** The plugin cuts text to RetailCRM's length limits and leaves out values in a format RetailCRM rejects, logging each one.
- **Large Catalogs:** The plugin reads the catalog 100 products at a time and streams the file to the File Module, so it never holds all products or the whole file in memory.
- **Scheduled and Manual Generation:** The plugin generates each feed again on its own interval, from 10 minutes to 1 day, and on demand with **Launch now**.
- **Offer Hook:** The `setItems` workflow hook of the Feed Module lets your project change the offers before the plugin writes them, for example to add a vendor or a VAT rate.
- **Admin UI:** Create and manage feeds in Medusa Admin under **Settings → Feeds**, or keep a feed's settings with your other integrations in the [Integration Module](https://docs.gorgojs.com/medusa-modules/integration).

## What Is ICML

[RetailCRM](https://www.retailcrm.ru/) loads a store's catalog from a file in the [ICML](https://docs.retailcrm.ru/developers/modules/icml/) format. RetailCRM is a CRM for online stores used across the CIS and sold elsewhere as Simla.com. ICML extends the YML format with the data a CRM needs, such as the IDs and XML IDs of products and the stock of offers, and describes catalogs where a product has several offers, one per SKU. The file has no element for a product, and RetailCRM groups the offers that share a `productId` into one product.

## 💬  Support & Community

Got questions or ideas about the plugin? Join the Telegram support chat – [@gorgojs_chat](https://t.me/gorgojs_chat)

Connect with other Medusa developers on Telegram – [@medusajs_chat](https://t.me/medusajs_chat)

The [Maintenance](https://docs.gorgojs.com/resources/maintenance) page explains how we test, update and fix the plugin.

## Requirements

- Medusa server v2.23.0 or later
- Node.js v22.23.4, v24.22.1, v26.12.1 or later

## Installation

```bash
yarn add @gorgo/medusa-feed @gorgo/medusa-feed-retailcrm
# or
npm install @gorgo/medusa-feed @gorgo/medusa-feed-retailcrm
```

## Configuration

The plugin runs on the [Feed Module](https://www.npmjs.com/package/@gorgo/medusa-feed). Register the module with the RetailCRM provider, and the plugin itself, in `medusa-config.ts`:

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

The plugin takes no options and needs no environment variables. It writes the feed files through Medusa's File Module, which Medusa registers with the local file provider unless your configuration registers it. In production, register the file provider you use, such as S3.

Then run the migrations with `npx medusa db:migrate`, restart the server and create a feed in Medusa Admin under **Settings → Feeds**. Choose a sales channel and a currency in the feed's settings, then edit the feed and turn on **Active**, because a new feed is inactive and isn't generated on schedule. After the first generation, give the feed's link to RetailCRM on the **Catalogue** tab of the store's settings, as [RetailCRM's guide to loading a catalog](https://docs.simla.com/users/administration/stores/add-new-store/catalogue-uploading/) describes.

To set the feed up in **Settings → Integrations** instead, follow [Set Up a Feed in the Integration Module](https://github.com/gorgojs/medusa-integrations/blob/HEAD/packages/modules/feed/README.md#set-up-a-feed-in-the-integration-module).

## Documentation

The complete installation, configuration, and usage guide for this plugin is available on the [Gorgo documentation website](https://docs.gorgojs.com/medusa-integrations/retailcrm-icml-feed).

## License

Licensed under the [MIT License](LICENSE).
