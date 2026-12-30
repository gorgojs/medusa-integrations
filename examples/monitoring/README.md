# `@gorgo/medusa-monitoring` example

Example for the [@gorgo/medusa-monitoring](../../packages/utils/monitoring) package, scaffolded from
the [Medusa DTC Starter](https://github.com/gorgojs/medusa-dtc-starter). The backend in
[`apps/backend`](./apps/backend) sends its errors, logs and requests with the package. The storefront
in [`apps/storefront`](./apps/storefront) sends its errors with the stock `@sentry/nextjs`, pointed at
Gorgo Monitoring. Nothing goes to Sentry.

## Prerequisites

- All the [common prerequisites](../README.md#prerequisites)
- The address of Gorgo Monitoring and its two keys, a secret one for the backend and a browser one for the storefront

## Installation & Development

The package isn't on npm yet, so publish it locally first:

```bash
yarn install                     # from the root of the repository
cd packages/utils/monitoring
yarn build && yarn yalc publish --private

cd ../../../examples/monitoring/apps/backend
npx yalc add @gorgo/medusa-monitoring
```

Then follow the [common instructions](../README.md#installation--development), and fill in:

```bash
# apps/backend/.env
GORGO_MONITOR_URL=https://<address>
GORGO_MONITOR_KEY=<secret key>

# apps/storefront/.env.local
NEXT_PUBLIC_GORGO_MONITOR_DSN=https://<browser key>@<address>/1
```

After a change in the package, run `yarn publish:local` in it and restart the backend.

## Breaking Things

Open http://localhost:8000/en/monitoring. Every link there causes one failure.

| Link | What to expect |
|---|---|
| Error 500 in a route | An error of the backend with its stack and cause, the request line and an error of the storefront, all with one `request_id` |
| Error 400 in a route | The request line and an error of the storefront with one `request_id` |
| One log of every level | `info` and above. Change `GORGO_MONITOR_LEVEL` to see fewer or more |
| Failed subscriber | An error with a stack. With Redis its level is `warn` |
| Uncaught exception, unhandled rejection | An error of the source `process` with a stack |
| Last error, then the process exits | The error arrives although the process has ended. Start the backend again afterwards |
| Links under Storefront | Errors from the browser and from the Next.js server |

A scheduled job also fails every five minutes. To break a real cart, set `DEMO_BROKEN_VARIANT_ID` in
`apps/backend/.env` to the id of a variant and add it to the cart.

## What the Example Adds to the Starter

Port these files into your own store:

| File | Change |
|---|---|
| [`apps/backend/instrumentation.ts`](./apps/backend/instrumentation.ts) | Turns the collector on |
| [`apps/storefront/src/instrumentation.ts`](./apps/storefront/src/instrumentation.ts), [`instrumentation-client.ts`](./apps/storefront/src/instrumentation-client.ts) | Start the Sentry SDK on the server and in the browser |
| [`apps/storefront/src/lib/monitoring`](./apps/storefront/src/lib/monitoring) | The SDK settings, which turn off the collection of personal data, and the link between an error and its `request_id` |
| [`apps/storefront/src/lib/config.ts`](./apps/storefront/src/lib/config.ts) | Sends `x-request-id` with every request to the backend except cached ones |
| [`apps/storefront/src/lib/util/medusa-error.ts`](./apps/storefront/src/lib/util/medusa-error.ts) | Keeps the original error as the cause, so its `request_id` isn't lost |
| [`apps/storefront/next.config.js`](./apps/storefront/next.config.js) | Adds the SDK to the build, with uploads and telemetry to Sentry turned off |

These exist only to break things, so leave them out of a real store:

- `apps/backend/src/api/store/monitoring`
- `apps/backend/src/subscribers/demo-failed.ts`
- `apps/backend/src/jobs/demo-failed.ts`
- `apps/backend/src/workflows/hooks/fail-add-to-cart.ts`
- `apps/storefront/src/app/[locale]/(main)/monitoring`
