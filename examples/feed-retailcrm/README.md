# `@gorgo/medusa-feed-retailcrm` example

Example for the [@gorgo/medusa-feed-retailcrm](https://www.npmjs.com/package/@gorgo/medusa-feed-retailcrm)
plugin and the [Feed Module](https://www.npmjs.com/package/@gorgo/medusa-feed) it runs on, scaffolded from the [Medusa DTC Starter](https://github.com/gorgojs/medusa-dtc-starter). Like
`all-integrations`, this example is backend-only. The plugin generates the catalog file in the backend and
RetailCRM downloads it from there, so there is no `apps/storefront`. The backend lives in
[`apps/backend`](./apps/backend) and is installed from the workspace root with yarn.

## Prerequisites

- All the [common prerequisites](../README.md#prerequisites)
- A [RetailCRM](https://www.retailcrm.ru/) account to load the feed into. Generating and serving the
  file needs no account at all.

## Configuration

Set up the environment variables for the backend:

```bash
cp apps/backend/.env.template apps/backend/.env
```

The plugin takes no credentials. What it needs is `MEDUSA_BACKEND_URL`, the public address of the
backend, which `.env.template` sets to `http://localhost:9000` for development.

## Installation & Development

Follow the [common instructions](../README.md#installation--development). They install the workspace,
migrate the database, create the `admin@medusajs.com` user with the password `supersecret`, seed the
demo catalog and start the backend. There is no storefront to start here, so run everything from
`apps/backend`.

## Exporting a RetailCRM Feed

1. Open the Admin at http://localhost:9000/app and go to **Settings → Feeds**. Create a feed
   with the RetailCRM format, a title and a file name made of lowercase Latin letters, digits, hyphens and underscores. See
   [RetailCRM ICML Feed](https://docs.gorgojs.com/medusa-integrations/retailcrm-icml-feed).

2. Open the feed and edit its settings. A feed cannot be generated until you choose a sales channel and
   a currency. Only products from that sales channel go into the file, and the prices in it are
   calculated in that currency. The shop name, the company, the product link template and the units
   your products store weight and dimensions in are optional.

3. A new feed is inactive. Edit it and turn on **Active** to have it generated on its own schedule, or
   launch it by hand from the same page with **Launch now**. Each run writes an ICML file into the local file store under `apps/backend/static`.

4. The file is served from the backend at:

   ```text
   {MEDUSA_BACKEND_URL}/feeds/{FEED_ID}/{FILE_NAME}.xml
   ```

   The route appends `.xml` to the file name stored on the feed, so a feed whose file name is
   `catalog` is served at `/feeds/{FEED_ID}/catalog.xml`. The Admin shows the link as
   **Feed link** once the file has been generated.

5. RetailCRM downloads that link over the public internet, so serve the backend through a tunnel
   before giving it to RetailCRM and point `MEDUSA_BACKEND_URL` at the tunnel:

   ```bash
   cd apps/backend
   yarn dev:tunnel
   ```

   The tunnel runs alongside the backend on `https://medusa-feed-retailcrm.loca.lt`.

## What the Example Adds to the Starter

The plugin is backend-only, so the whole integration is three files.

| File | Change |
|---|---|
| [`apps/backend/medusa-config.ts`](./apps/backend/medusa-config.ts) | Registers the Feed Module with the RetailCRM provider, the plugin itself so the Admin build picks up its translations, and a local file provider for development, since the starter only configures S3 and only in production |
| [`apps/backend/package.json`](./apps/backend/package.json) | Adds the module and the plugin, the tunnel scripts and `predev` to link their locally published copies before `dev` starts |
| [`apps/backend/.env.template`](./apps/backend/.env.template) | Points `DB_NAME` at `medusa_feed_retailcrm`, drops the storefront onboarding variable, since there is no storefront, and documents `MEDUSA_BACKEND_URL` |

The seed scripts are the starter's own and are not changed, so the seed creates no feed. Create one
in the Admin as described above. Nothing else in the starter's code changes.
