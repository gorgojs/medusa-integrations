# `@gorgo/medusa-monitoring`

Sends errors, logs and HTTP requests of a Medusa backend to Gorgo Monitoring. The package isn't
published yet.

## Setup

Call it from `instrumentation.ts` in the root of the backend. Medusa runs `register()` once at start,
before it takes requests.

```ts
import { registerMonitoring } from "@gorgo/medusa-monitoring"

export function register() {
  registerMonitoring()
}
```

Set the address and the secret key in `.env`. Nothing is collected until both are set.

```bash
GORGO_MONITOR_URL=
GORGO_MONITOR_KEY=
```

## What It Sends

| Source | Entries |
|---|---|
| Medusa logger | Everything the store, its plugins and Medusa log, with the stack and the cause of an error |
| HTTP requests | Method, route, path without the query, status and duration. `/health` is skipped |
| `console.*` | A copy of what is printed |
| Process | Uncaught exceptions and unhandled rejections |

An entry made while a request is handled carries `request_id`, the same as `req.requestId` in Medusa.
Medusa takes it from the `x-request-id` header, so a storefront that sends the header can be matched
with the backend. Scheduled jobs have no `request_id`, and with Redis neither do subscribers.

## Options

Pass an option to `registerMonitoring()` or set its variable. The option wins.

| Option | Variable | Default | Values |
|---|---|---|---|
| `url` | `GORGO_MONITOR_URL` | none | Address of the service |
| `key` | `GORGO_MONITOR_KEY` | none | Secret key of the backend |
| `level` | `GORGO_MONITOR_LEVEL` | `info` | The lowest level sent, one of `error`, `warn`, `info`, `debug` |
| `requests` | `GORGO_MONITOR_REQUESTS` | `all` | `all`, `errors` for 4xx, 5xx and aborted requests, or `none` |
| `beforeSend` | none | none | A function that returns the entry, changed or not, or `null` to drop it |

What the store prints doesn't change: `LOG_LEVEL` decides that, and `level` decides what is sent.
Entries with a stack and process crashes are sent at any level, because with Redis Medusa logs a
failed subscriber as `warn`.

```ts
registerMonitoring({
  level: "warn",
  beforeSend: (entry) => (entry.path === "/store/noisy" ? null : entry),
})
```

## When Entries Are Lost

Entries leave in the background, errors at once and the rest once a second. While the service is
unavailable, the last 5,000 entries wait in memory. When the process exits, the last 500 are sent
before it ends, which holds the exit for 2 seconds at most.

Entries still in memory are lost when the process is killed with `SIGKILL` or runs out of memory.

## Development

```bash
yarn test:unit
yarn publish:local   # builds and pushes the package to the examples linked with yalc
```

See [`examples/monitoring`](../../../examples/monitoring) for a store with both sides connected.
