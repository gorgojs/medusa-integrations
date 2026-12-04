<h1 align="center">
Gorgo Event Log for Medusa
</h1>

<p align="center">
  The journal of what your plugins did — exchanges, imports, webhooks and errors — in Medusa Admin.
  <br/>
  <a href="https://github.com/gorgojs/medusa-integrations/blob/HEAD/packages/modules/event-log/README-ru.md">Читать README на русском ↗</a>
</p>

<br/>

## What it does

Plugins and your own code write named events through `getEventLogger` from `@gorgo/event-logger`, a
package without dependencies. `@gorgo/medusa-event-log` masks them, queues them and sends them to the storages
you list. Admin gets **Settings → Event log**: a table with filters, a card per event, every event of one
run, and a status block showing where the journal goes. The order's page gets the order's history:
its own events and those of its cart, payment sessions, payments, fulfillments and returns, whoever
wrote them.

A writer ties an event to an order by the key it knows: `order_id`, `cart_id`, `payment_session_id`,
`payment_id` (Medusa's payment), `fulfillment_id`, `return_id`, or `order_ids`, a list of the
orders a batch went through. The journal finds the order's links when it is read, so a payment
provider that only knows the payment session still shows on the order's page.

Without this plugin, plugins keep writing to the server output as before.

## Install

```bash
yarn add @gorgo/medusa-event-log
```

```ts
// medusa-config.ts
module.exports = defineConfig({
  plugins: [
    {
      resolve: "@gorgo/medusa-event-log",
      options: {
        providers: [
          {
            resolve: "@gorgo/medusa-event-log/providers/event-log-victorialogs",
            id: "vl",
            options: { url: process.env.VICTORIALOGS_URL },
          },
        ],
      },
    },
  ],
})
```

## Storages

| Provider | Writes | Reads in Admin | For |
|---|---|---|---|
| `event-log-victorialogs` | OTLP to your VictoriaLogs (`url`, `headers`) | yes | your own storage |
| `event-log-local` | this process's memory (`max_events`, 5000 by default) | yes | development and tests |

Every event goes to every storage. With several readable storages, mark the one Admin opens with
`is_default: true`.

```ts
providers: [
  {
    resolve: "@gorgo/medusa-event-log/providers/event-log-victorialogs",
    id: "vl",
    options: { url: process.env.VICTORIALOGS_URL, headers: { Authorization: `Bearer ${process.env.VICTORIALOGS_TOKEN}` } },
  },
]
```

## Writing events from your code

```bash
yarn add @gorgo/event-logger
```

```ts
import { defineEvents, getEventLogger } from "@gorgo/event-logger"

const acmeEvents = defineEvents({
  "sync.finished": {
    label: "acme.journal.syncFinished",
    attributes: { synced: { type: "count" }, failed: { type: "count", facet: true } },
  },
})

const log = getEventLogger(container, { plugin: "@acme/medusa-acme", label: "Acme", events: acmeEvents })
await log.event("sync.finished", { synced: 120, failed: 0 })
```

The source says who wrote the event, and Admin filters by it:

- `{ integration: "<identifier>" }` for a package with an integration descriptor, from anywhere in that package;
- `{ plugin: "<package name>" }` for any other plugin;
- `{ app: true }` for your store's code, or `{ app: "crm" }` for one part of it.

`log.with({ ... })` returns the same writer adding those attributes to every event.

A writer registers the source's catalog when it is made. If your package makes its writer late,
for example on the first payment, declare the catalog when the package loads, so Admin and the
storages know the source before anything is written:

```ts
import { registerEventSource } from "@gorgo/event-logger"

registerEventSource({ plugin: "@acme/medusa-acme", label: "Acme", events: acmeEvents, translations })
```

It needs no container and never throws. An integration does not need it: the integration module
declares the `events` and `translations` of every descriptor when Medusa starts.

## Which levels are kept

The journal keeps `info`, `warn` and `error`. `debug` lines reach it and are dropped, until you turn
them on for one source while you look for a problem:

```ts
options: {
  level: "info",                          // the lowest level kept from any source
  levels: { "integration:1c": "debug" },  // per source, over `level`
  providers: [/* ... */],
}
```

Never written to the journal: values under keys like `token`, `secret`, `password`, `api_key`,
`authorization`, `signature`, `license` at any depth. Strings are cut at 2000 characters, attributes
at 16 KB.

## License

[FSL-1.1-MIT](./LICENSE.md). You may use, modify and redistribute it for anything except offering a
competing product; every version becomes MIT two years after its release.
