# Event Log example

A Medusa backend with Gorgo Event Log (`@gorgo/medusa-event-log`). It keeps the journal in memory or
in your own VictoriaLogs and shows it in Admin under **Settings → Event Log**. Every kind of writer
the journal knows writes to it here:

| Source | Who writes |
|---|---|
| `app:orders`, `app:loyalty` | the store's own code, see below |
| `integration:tkassa` | T-Kassa through the integration module |
| `integration:yookassa` | YooKassa through the integration module, two instances |
| `app:demo` | the demo script |
| `medusa` | Medusa's own events from its event bus, written by the journal's bridge, see below |

The store's own code writes in three ways:

| File | What it writes |
|---|---|
| `src/subscribers/order-placed.ts` | the store's review of every placed order under `app:orders`: approved, or a warning that it needs a manual review and why, with a link to the order |
| `src/jobs/recalculate-loyalty.ts` | a nightly run under `app:loyalty`: `started`, the result, `finished` with its status |
| `src/scripts/seed-event-log.ts` | enough order reviews and runs to try the filters, search and scrolling |

`src/event-log/catalog.ts` declares these events: their names, messages, attribute types and which
attributes Admin offers as filters. `src/admin/i18n/index.ts` gives Admin their English and Russian
names. The review rules live in `src/event-log/order-review.ts`: a total above 50 000 RUB or 500
EUR/USD, or five items and more, sends an order to a manual review.

The subscriber does not write `order.placed` itself: the bridge below already writes Medusa's event.
Store code writes what only the store knows, here the result of its own rules, and both show up
side by side when you filter the journal by the order.

Medusa's own events reach the journal through the bridge in `@gorgo/medusa-event-log`: it listens to
the events named in the plugin's `events` option and writes them under the source `medusa`, with
the order each one belongs to. A payment and a shipment are matched to their order through Medusa's
module links, so the journal says "Refund of 300 RUB for order #4". This example sets the option in
`medusa-config.ts`:

```ts
{
  resolve: "@gorgo/medusa-event-log",
  options: {
    events: ["order.*", "order-edit.*", "payment.captured", "payment.refunded", "customer.created"],
    providers,
  },
}
```

Without the option the journal writes a short default list: `order.placed`, `order.canceled`,
`order.completed`, `order.fulfillment_created`, `order.return_requested`, `payment.captured` and
`payment.refunded`.

`<area>.*` expands to every event Medusa's core emits in that area, a name of your own (`brand.synced`)
is written as it comes, and `false` turns the bridge off. `auth.*`, `user.*`, `invite.*` and
`payment.webhook_received` are never written.

## Prerequisites

- Node.js 22 or later and Yarn 4.
- Docker for PostgreSQL and VictoriaLogs.
- This repository installed and built (`yarn install` and `yarn build` in its root).

## Start PostgreSQL and VictoriaLogs

`examples/docker-compose.yml` has both. From `examples/`:

```bash
docker compose up -d db victorialogs
```

The `db` container creates the `medusa_event_log` database on its first start. If its volume is
older than this example, create the database yourself:

```bash
docker exec db createdb -U postgres medusa_event_log
```

VictoriaLogs listens on `http://localhost:9428` and keeps logs for 30 days.

## Publish the packages locally

The example takes the event log, the integration module and the payment plugins from this
repository through the local [yalc](https://github.com/wclr/yalc) store, so it runs the code of
your working copy. `yarn build` in the root of the repository has built them, so publish each of
them once as it is:

```bash
# from the root of the repository
(cd packages/utils/event-logger && npx yalc publish --private --no-scripts)
(cd packages/modules/event-log && npx yalc publish --private --no-scripts)
(cd packages/modules/integration && npx yalc publish --private --no-scripts)
(cd packages/providers/payment-tkassa && npx medusa plugin:publish)
(cd packages/providers/payment-yookassa && npx medusa plugin:publish)
```

## Set up the backend

```bash
cd examples/event-log
yarn install
cd apps/backend
cp .env.template .env
yarn predev       # adds the published packages to the backend
yarn install      # installs them
yarn medusa db:migrate
yarn medusa user -e admin@medusajs.com -p supersecret
```

`yarn predev` runs `yalc add` and `medusa plugin:add` for every package of the example. It changes
`apps/backend/package.json` and `yarn.lock`. Don't commit these changes. The `@gorgo/event-logger`
resolution in the root `package.json` points the plugin's own dependency to the same yalc copy. It
goes away once `@gorgo/event-logger` is on npm.

`medusa-config.ts` loads all of these packages, so `db:migrate` and every other `medusa` command
need them added first.

## Run the backend

```bash
yarn dev
```

`yarn dev` runs `yarn predev` and `yarn install` again before it starts, so a package published
since the last start is picked up. Open `http://localhost:9000/app`, log in with the user you
created and go to **Settings → Event Log**.

## Fill the journal

In a second terminal, from `apps/backend`, while the backend is running:

```bash
yarn seed          # 300 order reviews and 3 loyalty runs of the store's own code
yarn seed 2000     # as many order reviews as you like
yarn demo          # every other writer: T-Kassa, YooKassa, a demo of groups and Medusa's events
yarn demo medusa   # only Medusa's events: five real orders through Medusa's workflows
```

`yarn demo [tkassa] [yookassa] [app] [medusa]` runs the writers you pick, all four without
arguments.

- **T-Kassa** and **YooKassa** are called the way Medusa calls them at checkout: create, capture,
  refund and cancel a payment, a signed and a forged webhook, a request the bank refuses. The banks
  are mocked inside the script with `msw`, so no account is needed. The script enters each shop's
  credentials in its integration, as a merchant does in Admin, so the integrations show up under
  **Settings → Integrations** with their journal section. YooKassa writes from two instances, each
  with its own shop. Each payment belongs to a real order: the script places it,
  and Medusa's payment module opens the payment session, so the **Event Log** section on the
  order's page shows what the provider wrote about its payment.
- **Store code** writes two groups, one ending partial and one failing.
- **Medusa** creates five real orders in the RUB region (or the first one) and runs them through
  Medusa's own workflows: paid and completed, paid and partly refunded, canceled, paid, and only
  placed. The script does not write to the journal itself: Medusa emits `order.placed`,
  `payment.captured`, `order.completed`, `payment.refunded` and `order.canceled`, and the bridge
  writes them under `medusa`, as it does in the running backend. The store's subscriber adds its
  review of each order under `app:orders`. `medusa exec` loads the plugins' and the store's
  subscribers, the bridge among them. An order created this way emits no `order.placed`, a cart
  completed in a storefront does, so the script emits it for every order. Each run adds five new
  orders, which also show up under **Orders** in Admin. Open one of them: the **Event Log** section
  under the order shows its history, and **View all** opens it in the journal.

Both scripts run in their own process, so the backend sees their events only through a storage both
share. Keep `VICTORIALOGS_URL` set in `.env` for them. `DEMO_BACKEND_URL` changes the address the
demo prints at the end, `http://localhost:9000` by default.

To see the subscriber and the bridge write a real order, place one from a storefront or from a draft
order in Admin. On the order's page **Mark as paid**, a refund or **Cancel order** each add an event
under `medusa`.

## Memory, VictoriaLogs or no journal

`medusa-config.ts` sets the journal up by `EVENT_LOG`, one command for each setup, from
`apps/backend`:

```bash
yarn dev                      # VictoriaLogs when VICTORIALOGS_URL is set in .env, memory otherwise
EVENT_LOG=victorialogs yarn dev   # VictoriaLogs at VICTORIALOGS_URL
EVENT_LOG=local yarn dev          # the memory of the backend process
EVENT_LOG=none yarn dev           # the module without a storage
EVENT_LOG=off yarn dev            # no @gorgo/medusa-event-log in the config at all
```

- **VictoriaLogs**: the journal outlives a restart and is shared by the backend, the scripts and
  any worker.
- **Memory** (`event-log-local`): the journal stays in the backend process and is gone after a
  restart. The seed and demo scripts write to their own process, so only what the backend writes
  itself shows up: the store's own code and Medusa's events.
- **No storage**: the journal page says no storage is configured, and the first event written prints
  how to add one. Events go to stdout only.
- **Off**: what a store sees before it adds the journal. The writers keep writing to stdout, the
  first of them prints how to turn the journal on, Admin has no journal page, and the integration
  page says the journal is not installed. `yarn seed` and `yarn demo` need the journal and fail here.

The **Storages** button on the journal page shows where the events go and lets you write a test
event.

## Query VictoriaLogs directly

VictoriaLogs has its own UI at `http://localhost:9428/select/vmui`. The journal's own fields are
under `gorgo.*`, event attributes under `attr.*`:

```
"gorgo.source":"app:orders" AND "attr.currency":"EUR"
```

## Develop the packages

For the payment plugins, run `yarn dev` in the package folder and keep it open. It is
`medusa plugin:develop`, which rebuilds the plugin on every change and pushes it to the example:

```bash
cd packages/providers/payment-tkassa && yarn dev
```

`@gorgo/medusa-event-log` and `@gorgo/medusa-integration` are private packages, which
`plugin:develop` refuses to publish, and `@gorgo/event-logger` is a library. After a change, rebuild
the package and push it by hand:

```bash
yarn workspace @gorgo/medusa-event-log build
cd packages/modules/event-log && npx yalc push --private --no-scripts
```

`yalc push` updates the copy in `apps/backend/.yalc`, and `yarn install` in `examples/event-log`
copies it into `node_modules`. Admin keeps the old code in the Vite cache. Stop the backend, delete
`apps/backend/node_modules/.vite`, start it again and reload the page without cache.
