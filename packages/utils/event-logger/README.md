<h1 align="center">
Gorgo Event Logger
</h1>

<p align="center">
  <a href="https://docs.gorgojs.com/medusa-modules/event-log/event-logger">Documentation</a>
  <br/>
  The writer of the Gorgo event log for Medusa plugins, integrations and store code. It has no dependencies, and without the Event Log Module it writes to the server output only.
  <br/>
  <a href="https://github.com/gorgojs/medusa-integrations/blob/HEAD/packages/utils/event-logger/README-ru.md">Читать README на русском ↗</a>
</p>

<br/>

## What It Does

`@gorgo/event-logger` gives your code a writer for the [Event Log Module](https://docs.gorgojs.com/medusa-modules/event-log). Each event has a name from your catalog, a level and attributes. The module masks secrets, queues the event and sends it to its storages, and the Medusa Admin shows it on **Settings → Event Log**, on the order's page and on the integration's page.

When the Event Log Module isn't installed, the writer prints the same lines to the Medusa logger, so a plugin can depend on this package without making the module a requirement.

## Installation

```bash
yarn add @gorgo/event-logger
# or
npm install @gorgo/event-logger
```

## Usage

Declare the events a source writes, then get a writer from the container and write them:

```ts
import { defineEvents, getEventLogger } from "@gorgo/event-logger"

const acmeEvents = defineEvents({
  "sync.finished": {
    label: "acme.eventLog.syncFinished.label",
    message: "acme.eventLog.syncFinished.message",
    attributes: {
      synced: { type: "count" },
      failed: { type: "count", facet: true },
    },
  },
})

const log = getEventLogger(container, { plugin: "@acme/medusa-acme", label: "Acme", events: acmeEvents })

await log.event("sync.finished", { synced: 120, failed: 0 })
await log.warn("The Acme API answered slowly", { attributes: { ms: 4200 } })
```

The source says who wrote the event:

- `{ integration: "<identifier>" }` for a provider of the [Integration Module](https://docs.gorgojs.com/medusa-modules/integration);
- `{ plugin: "<package name>" }` for any other plugin;
- `{ app: true }` for your store's code, or `{ app: "orders" }` for one part of it.

A writer also groups the events of one exchange or job into a run with `group`, or with `startRun` and `finishRun`, and `with` returns a writer that adds the same attributes to every event. Writing never throws and never waits for the network.

## Documentation

- [Event Logger](https://docs.gorgojs.com/medusa-modules/event-log/event-logger) – every function and option of this package.
- [Write Events to the Event Log](https://docs.gorgojs.com/medusa-modules/event-log/write-events) – the guide to writing from plugins, workflows, routes and providers.
- [Event Catalog](https://docs.gorgojs.com/medusa-modules/event-log/event-catalog) – how to declare a source's events and their attributes.

## License

[MIT](./LICENSE).
