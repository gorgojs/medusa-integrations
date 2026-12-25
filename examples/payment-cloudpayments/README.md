# `@gorgo/medusa-payment-cloudpayments` example

Example for the [@gorgo/medusa-payment-cloudpayments](https://www.npmjs.com/package/@gorgo/medusa-payment-cloudpayments)
plugin, built from the [Medusa DTC Starter](https://github.com/gorgojs/medusa-dtc-starter). The
backend lives in [`apps/backend`](./apps/backend) and the storefront in
[`apps/storefront`](./apps/storefront), both installed from the workspace root with yarn.

## Prerequisites

- All the [common prerequisites](../README.md#prerequisites)
- A [CloudPayments](https://cloudpayments.ru) site in test mode, with its Public ID and API Secret from the site settings in the dashboard
- A public address for the local backend, such as the tunnel below, so CloudPayments can send notifications

## Configuration

Set up environment variables for both apps:

```bash
cp apps/backend/.env.template apps/backend/.env
cp apps/storefront/.env.template apps/storefront/.env.local
```

This example registers CloudPayments through the
[Integration Module](https://docs.gorgojs.com/medusa-modules/integration), so its keys are stored
encrypted rather than read from the environment at runtime. The backend only needs
`INTEGRATION_ENCRYPTION_KEY`, which `.env.template` already sets to `supersecret` for development.

If you already have the keys, fill in `SEED_CLOUDPAYMENTS_PUBLIC_ID` and
`SEED_CLOUDPAYMENTS_API_SECRET` in `apps/backend/.env` before the next step. The seed migration
script reads them once and stores them through the Integration Module. Leave them blank to enter the
keys in Medusa Admin instead.

The seed writes one-stage payment with receipts off, and offers CloudPayments in the regions that pay
in roubles. The storefront opens in the `ru` region.

## Installation & Development

Follow the [common instructions](../README.md#installation--development). They install the workspace,
migrate the database, create the `admin@medusajs.com` user with the password `supersecret`, seed the
demo catalog and start both apps.

## Connecting CloudPayments

1. Open the Admin at http://localhost:9000/app and go to **Settings → Integrations → CloudPayments**.
   Fill in the **Public ID** and the **API Secret** if the seed did not, and test the connection.

2. The seed already lists CloudPayments among the payment providers of every region whose currency
   is `RUB`. A region you add by hand needs it too, under **Settings → Regions**.

3. Give the backend a public address:

   ```bash
   cd apps/backend
   yarn dev:tunnel
   ```

   The tunnel runs alongside the backend on `https://medusa-cloudpayments.loca.lt`.

4. In the CloudPayments dashboard, open the site settings and turn on the notifications with these
   URLs. Choose the `POST` method, the UTF-8 encoding and the CloudPayments format for each one.

   | Notification | URL | Needed |
   |---|---|---|
   | Check | `https://medusa-cloudpayments.loca.lt/hooks/cloudpayments/check` | Required |
   | Pay | `https://medusa-cloudpayments.loca.lt/hooks/cloudpayments/pay` | Required |
   | Confirm | `https://medusa-cloudpayments.loca.lt/hooks/cloudpayments/confirm` | For two-stage payment |
   | Fail | `https://medusa-cloudpayments.loca.lt/hooks/cloudpayments/fail` | Optional |
   | Refund | `https://medusa-cloudpayments.loca.lt/hooks/cloudpayments/refund` | Optional |
   | Cancel | `https://medusa-cloudpayments.loca.lt/hooks/cloudpayments/cancel` | Optional |

5. Fill a cart in the storefront, choose **CloudPayments** and pay with a test card. Any future
   expiry date and any CVV work.

   | Card | 3-D Secure | Result |
   |---|---|---|
   | `4242 4242 4242 4242`, `2200 0000 0000 0004` | Yes | Success |
   | `4012 8888 8888 1881`, `2202 2022 0220 2200` | Yes | Insufficient funds |
   | `4000 0000 0000 3055`, `2202 0000 0000 3055` | No | Success |
   | `4000 0566 5566 5556`, `2203 0000 0000 0043` | No | Insufficient funds |

### Holding the Money

Turn **One-stage payment** off in the integration's settings to hold the amount instead of charging
it. The order is placed with the payment authorized, and you capture it from the order in the Admin.
Only the full amount is captured. Cancel the payment in the Admin to release the hold. Turn on the
Confirm notification as well.

### The Second Receipt

Receipts go through CloudKassir, which has to be connected to your CloudPayments site. Turn **Send
receipts** on and choose the taxation system and the VAT rates. With **Receipt scheme** set to **100%
prepayment and a full settlement receipt**, the payment sends a prepayment receipt, and the full
settlement receipt follows when the order is delivered or shipped, as **Send the second receipt**
says. That scheme also needs the **INN** your cash register is registered to.

## What the Example Adds to the Starter

The example is the starter with the plugin wired in. The files below are what changes outside the
starter's own code. Port them into your own project to get the same setup.

| File | Change |
|---|---|
| [`apps/backend/medusa-config.ts`](./apps/backend/medusa-config.ts) | Registers the integration provider `cloudpayments-1`, the plugin itself for its Admin extensions and webhook routes, and the payment provider `cloudpayments` bound to that integration id |
| [`apps/backend/package.json`](./apps/backend/package.json) | Adds the plugin, the tunnel scripts and `predev` to link a locally published copy of the plugin before `dev` starts |
| [`apps/backend/.env.template`](./apps/backend/.env.template) | Points `DB_NAME` at `medusa_payment_cloudpayments` and adds the optional `SEED_CLOUDPAYMENTS_PUBLIC_ID` and `SEED_CLOUDPAYMENTS_API_SECRET` the seed reads |
| [`apps/backend/src/migration-scripts/lib/example-data.ts`](./apps/backend/src/migration-scripts/lib/example-data.ts) | Configures CloudPayments through the Integration Module and adds it to every region that pays in roubles. The seed runs it from `initial-data-seed.ts` through the export added to `lib/index.ts` |
| [`apps/storefront/.env.template`](./apps/storefront/.env.template) | Opens the storefront in the `ru` region |
| [`apps/storefront/src/lib/constants.tsx`](./apps/storefront/src/lib/constants.tsx) | Adds `isCloudPayments`, the method's label and a `deferred` entry in `paymentSessionDataBuilders`, so picking CloudPayments starts no payment session |
| [`apps/storefront/src/lib/util/cloudpayments.ts`](./apps/storefront/src/lib/util/cloudpayments.ts) | The widget script's address, the type of `window.cp` and the widget language |
| [`apps/storefront/src/app/[locale]/(checkout)/checkout/page.tsx`](./apps/storefront/src/app/[locale]/(checkout)/checkout/page.tsx) | Tells the payment wrapper whether the cart's region takes CloudPayments |
| [`apps/storefront/src/modules/checkout/components/payment-wrapper/`](./apps/storefront/src/modules/checkout/components/payment-wrapper/) | `cloudpayments-wrapper.tsx` loads the widget script |
| [`apps/storefront/src/modules/checkout/components/checkout-payment-section/index.tsx`](./apps/storefront/src/modules/checkout/components/checkout-payment-section/index.tsx) | Starts no session for a deferred provider |
| [`apps/storefront/src/modules/checkout/components/payment-button/`](./apps/storefront/src/modules/checkout/components/payment-button/) | `providers/cloudpayments.tsx` starts the session, opens the widget with `data.widget` and places the order |
| [`apps/storefront/messages/*.json`](./apps/storefront/messages/) | The method's label in all 36 locales |
