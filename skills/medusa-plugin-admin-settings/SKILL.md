---
name: medusa-plugin-admin-settings
description: Give a Medusa 2 plugin, module provider or custom module a settings page in Medusa Admin, so store admins change its options (API keys, credentials, sandbox or live mode, webhook secrets, feature switches) without editing medusa-config.ts or redeploying. Uses the Integration Module (@gorgo/medusa-integration, MIT), which generates the form from a descriptor, encrypts secrets, validates values and keeps a change history. Use when building a Medusa plugin or provider that takes options, when asked to add plugin settings to Medusa Admin, to make a provider configurable from the Admin, or to stop reading an API key from medusa-config.ts or an environment variable.
---

# Medusa Plugin Settings in Medusa Admin

Medusa passes options to a plugin, a module or a module provider from `medusa-config.ts`, usually read
from environment variables. Changing one means editing the environment and redeploying the Medusa
application. Medusa Admin has no page where a store admin changes a plugin's options.

Building that by hand takes a data model, a module service, Admin API routes, an Admin UI route with
a form, encryption for secrets and validation, for every plugin. The Integration Module
(`@gorgo/medusa-integration`, MIT) does all of it. A provider declares its options once in a
descriptor, the module generates the settings page under **Settings → Integrations**, stores secrets
encrypted and validates the values, and your code reads the options with `resolveIntegrationOptions`.

## When to Use It

- Options a store admin changes after deployment: API keys, credentials, merchant IDs, sandbox or
  live mode, webhook secrets, switches that turn a feature on or off.
- A provider that runs as several instances with their own settings, for example one per country.

Keep in `medusa-config.ts` what no admin should change at runtime, such as a database or Redis URL.

## Before You Start

Check `medusa-config.ts` of the Medusa application for a `plugins` entry with
`resolve: "@gorgo/medusa-integration"`. The Gorgo DTC Starter and its examples already have one. If
it's missing, install the module (Medusa v2.23.0 or later):

```bash
yarn add @gorgo/medusa-integration
```

Register it in `medusa-config.ts`:

```ts
module.exports = defineConfig({
  // ...
  plugins: [
    {
      resolve: "@gorgo/medusa-integration",
      options: {
        encryptionKey: process.env.INTEGRATION_ENCRYPTION_KEY,
        providers: [],
      },
    },
  ],
})
```

Add `INTEGRATION_ENCRYPTION_KEY` to `.env` (generate one with `openssl rand -hex 32`), then run
`yarn medusa db:migrate`.

In a plugin, add `@gorgo/medusa-integration` as a peer dependency and a dev dependency.

## Steps

### 1. Declare the Options in a Provider

Create `src/providers/integration-my/services/my-integration.ts`. Replace `my` with an identifier no
other provider uses:

```ts
import {
  AbstractIntegrationProviderService,
  defineIntegration,
  z
} from "@gorgo/medusa-integration"

const descriptor = defineIntegration({
  category: "payment",
  displayName: "my.name",
  options: {
    apiKey: {
      type: "string",
      control: "secret",
      secret: true,
      required: true,
      minLength: 1,
      label: "my.apiKey"
    },
    sandbox: {
      type: "boolean",
      control: "switch",
      default: false,
      label: "my.sandbox"
    },
  },
  sections: [
    {
      id: "credentials",
      title: "my.credentials",
      options: ["apiKey", "sandbox"]
    },
  ],
  testConnection: async ({ options }) => {
    const res = await fetch("https://api.my.com/ping", {
      headers: { Authorization: `Bearer ${options.apiKey}` },
    })

    return res.ok
      ? { status: "passed" }
      : { status: "failed", message: `My responded with ${res.status}` }
  },
})

export type MyOptions = z.infer<typeof descriptor.optionsSchema>

export class MyIntegrationProvider extends AbstractIntegrationProviderService {
  static identifier = "my"

  get descriptor() {
    return descriptor
  }
}

export default MyIntegrationProvider
```

### 2. Export the Provider Definition

Create `src/providers/integration-my/index.ts`:

```ts
import { ModuleProvider } from "@medusajs/framework/utils"
import { INTEGRATION_MODULE } from "@gorgo/medusa-integration"
import MyIntegrationProvider from "./services/my-integration"

export default ModuleProvider(INTEGRATION_MODULE, {
  services: [MyIntegrationProvider],
})
```

### 3. Register the Provider

Add the provider to the module's `providers` and list the plugin itself in `plugins`:

```ts
plugins: [
  {
    resolve: "@gorgo/medusa-integration",
    options: {
      encryptionKey: process.env.INTEGRATION_ENCRYPTION_KEY,
      providers: [
        {
          resolve: "<your-plugin-package>/providers/integration-my",
          options: {},
        },
      ],
    },
  },
  {
    resolve: "<your-plugin-package>",
    options: {},
  },
],
```

A provider inside the Medusa application itself is registered by its path, such as
`./src/providers/integration-my`, and needs no `plugins` entry.

### 4. Add the Translations

`displayName`, section `title`, and option `label`, `hint` and `placeholder` are i18n keys. Put the
texts in `src/admin/i18n/json/<lang>.json` under the identifier (`{ "my": { "name": "My Payments",
"apiKey": "API key", ... } }`) and export every language from `src/admin/i18n/index.ts`.

### 5. Read the Options

Read the saved options wherever the plugin needs them, such as in a payment provider, a route, a
subscriber or a workflow step:

```ts
import { resolveIntegrationOptions } from "@gorgo/medusa-integration"
import type { MyOptions } from "../../integration-my/services/my-integration"

const options = await resolveIntegrationOptions<MyOptions>({
  identifier: "my",
})
```

`options` comes back decrypted, validated and typed. The call throws a `MedusaError` when the
integration isn't configured, is disabled or is incomplete.

### 6. Check It

Start the server, open **Settings → Integrations** in Medusa Admin, fill in the options and run
**Test connection** from the action menu next to the integration's name.

## Rules That Break Silently

- Leave out `id` in the `providers` entry while the provider has one instance. It then registers as
  `int_<identifier>` and is read with `{ identifier }`. With an `id`, pass the same value as
  `instance_id`, or `resolveIntegrationOptions` throws.
- A `required` string accepts an empty string. Add `minLength: 1` to anything that must be filled in.
- Mark every credential with both `secret: true` and `control: "secret"`. Without `secret: true` the
  value is shown in the Admin and kept in the change history in plain text. Without
  `control: "secret"` the Admin renders a plain text input.
- Without the plugin's own `plugins` entry the Admin doesn't load its translations and shows keys
  such as `my.apiKey` instead of text.
- `<your-plugin-package>/providers/integration-my` resolves only through the plugin's
  `"./providers/*"` export in `package.json`.

## Documentation

- [How to Manage Plugin Settings in Medusa Admin](https://docs.gorgojs.com/medusa-modules/integration/plugin-settings-in-admin)
- [How to Create an Integration Module Provider](https://docs.gorgojs.com/medusa-modules/integration/create-integration-module-provider)
- [Migrate an Existing Medusa Provider to the Integration Module](https://docs.gorgojs.com/medusa-modules/integration/migrate-provider-to-integration-module)
- [Integration Provider Descriptor](https://docs.gorgojs.com/medusa-modules/integration/descriptor), every option field by type
- [Reading Options](https://docs.gorgojs.com/medusa-modules/integration/reading-options)
- [All pages as plain text](https://docs.gorgojs.com/llms.txt)
