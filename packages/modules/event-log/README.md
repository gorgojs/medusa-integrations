<h1 align="center">
Event Log Module for Medusa
</h1>

<p align="center">
  <a href="https://docs.gorgojs.com/medusa-modules/event-log">Documentation</a>
  <br/>
  A Medusa module that keeps a log of what plugins, integrations and your own code did, from exchanges and payments to webhooks and errors, and shows it in Medusa Admin and on the order's page.
</p>

<br/>

<p align="center">
  <a href="https://medusajs.com">
    <img src="https://img.shields.io/badge/Medusa-^2.23.0-blue?logo=medusa" alt="Medusa" />
  </a>
  <a href="https://github.com/gorgojs/medusa-integrations/actions/workflows/update-medusa-version.yml">
    <img src="https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/gorgojs/medusa-integrations/main/.badges/medusa-event-log.json&logo=checkmarx" alt="Medusa" />
  </a>
  <a href="https://www.npmjs.com/package/@gorgo/medusa-event-log">
    <img src="https://img.shields.io/npm/v/@gorgo/medusa-event-log.svg?logo=npm&label=npm" alt="npm version" />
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

## What Is the Event Log Module

The Event Log Module keeps a log of what happens in your store besides the data itself, such as a payment a provider took, a webhook it got, a catalog an ERP exchange imported or a request to a third-party service that failed. Plugins, integrations and your own code write named events, and the module sends them to the storages you configure, such as Gorgo Logs, and shows them in the Admin.

The Event Log Module is useful when store admins and developers keep asking what happened to an order or whether last night's exchange ran, and the answer is buried in the server output of one of several processes. Plugins write through [`@gorgo/event-logger`](https://docs.gorgojs.com/medusa-modules/event-log/event-logger), a package without dependencies, so they don't require the module, and without it their events go to the server output as before.

## Features

- **Event log in Admin:** Search, filters, live updates, a volume chart and JSON or CSV export under **Settings → Event Log**. Each order's page shows the history of the order and its cart, payments, fulfillments and returns.
- **One writer for any code:** `getEventLogger` writes from plugins, providers, subscribers, scheduled jobs and workflow steps, and never throws or waits on the network. The events of one exchange or job form a run with a result, a duration and a problem count, and `debug` is kept only for the sources you turn it on for.
- **Event catalogs:** Declare events once with `defineEvents`, and the Admin shows them in the admin user's language, renders each attribute by type and filters on the ones you mark.
- **Events out of the box:** Medusa's order and payment events go to the log by default, and the `events` option in `medusa-config.ts` picks others or turns them off. [Integration Module](https://docs.gorgojs.com/medusa-modules/integration) providers that support the log write to it with no code on your side, and an integration's page shows its latest events.
- **Security:** Before an event leaves the process, the module masks secrets, emails, phone numbers and card data, so they never reach a storage, and cuts long strings.
- **Storages:** Every event goes to each registered storage, and one that fails doesn't stop the others. [Gorgo Logs](https://docs.gorgojs.com/medusa-modules/event-log/providers/gorgo) needs no database of your own, is free on the Start plan and is included with every paid Gorgo plugin. You can also host [VictoriaLogs](https://docs.gorgojs.com/medusa-modules/event-log/providers/victorialogs), use the [server's memory](https://docs.gorgojs.com/medusa-modules/event-log/providers/local) in development, or write a [provider](https://docs.gorgojs.com/medusa-modules/event-log/create-event-log-provider) for any other storage or OTLP receiver, such as an OpenTelemetry Collector.

## 💬  Support & Community

Got questions or ideas? Join the Telegram support chat [@gorgojs_chat](https://t.me/gorgojs_chat)

Connect with other Medusa developers on Telegram [@medusajs_chat](https://t.me/medusajs_chat)

The [Maintenance](https://docs.gorgojs.com/resources/maintenance) page explains how we test, update and fix the module.

## Requirements

- Medusa v2.23.0 or later
- Node.js v22.23.4 or later (22.x), v24.22.1 or later (24.x), or v26.12.1 or later

## Installation

```bash
yarn add @gorgo/medusa-event-log
# or
npm install @gorgo/medusa-event-log
# or
pnpm add @gorgo/medusa-event-log
```

## Configuration

Register the module in `medusa-config.ts` together with the storage the log is kept in, for example Gorgo Logs, which needs no log database of your own:

```ts
module.exports = defineConfig({
  plugins: [
    {
      resolve: "@gorgo/medusa-event-log",
      options: {
        providers: [
          {
            resolve: "@gorgo/medusa-event-log/providers/event-log-gorgo",
            id: "gorgo",
          },
        ],
      },
    },
  ],
})
```

> [!NOTE]
> Gorgo Logs is free on the Start plan and keeps the log of any Medusa store, Medusa's own events and your code's included. Create a project in the [Gorgo dashboard](https://app.gorgojs.com) and set its key in `GORGO_LICENSE_KEY`. To keep the log in your own storage instead, use [VictoriaLogs](https://docs.gorgojs.com/medusa-modules/event-log/providers/victorialogs). For a first look without a log database, use `@gorgo/medusa-event-log/providers/event-log-local`, which keeps the log in the server's memory.

The module keeps what it knows about each source of events in its own table. Run the migrations after you install or update it:

```bash
yarn medusa db:migrate
# or
npx medusa db:migrate
# or
pnpm medusa db:migrate
```

Once the migrations run, restart the server. Medusa Admin gets the **Settings → Event Log** page, and the order's page gets its history.

## Environment Variables

- **`GORGO_LICENSE_KEY`** – the key of your project in the Gorgo dashboard, the same key the paid Gorgo plugins use. The Gorgo storage sends the log with it and stays off without it. See [Gorgo Storage Provider](https://docs.gorgojs.com/medusa-modules/event-log/providers/gorgo).

## Documentation

The complete installation, configuration, and usage guide is available on the [Gorgo documentation website](https://docs.gorgojs.com/medusa-modules/event-log).

## License

Licensed under the [FSL-1.1-MIT License](LICENSE.md). You may use, modify and redistribute it for anything except offering a competing product, and every version becomes MIT two years after its release.
