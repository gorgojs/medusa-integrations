import { asValue } from "@medusajs/framework/awilix"
import { moduleProviderLoader } from "@medusajs/framework/modules-sdk"
import type { LoaderOptions, ModuleProvider } from "@medusajs/framework/types"

import {
  DEFAULT_INSTANCE_ID,
  FEED_REGISTRATIONS_KEY,
  feedProviderKey,
  linkedIntegrationKey,
  type FeedRegistration,
} from "../utils"

const readIntegrationId = (providerId: string, options: Record<string, unknown>) => {
  if (!("id" in options) || options.id === undefined) {
    return null
  }
  if (typeof options.id !== "string" || !options.id.trim()) {
    throw new Error(
      `[feed] "${providerId}": options.id must be the id of the integration the feed takes its settings from. ` +
        `Leave it out to set the feed up in Settings → Feeds.`
    )
  }
  return options.id
}

/**
 * Registers the feed formats of the plugin's `options.providers`. `options.id`
 * links a registration to an integration; without it the module stores the settings.
 */
export default async ({
  container,
  options,
}: LoaderOptions<{ providers?: ModuleProvider[] }>): Promise<void> => {
  const registrations = new Map<string, FeedRegistration>()
  container.register({ [FEED_REGISTRATIONS_KEY]: asValue(registrations) })

  await moduleProviderLoader({
    container,
    providers: options?.providers ?? [],
    registerServiceFn: async (klass: any, _container, details: any) => {
      const identifier: string | undefined = klass.identifier
      if (!identifier) {
        throw new Error(`[feed] The provider ${klass.name} has no static identifier.`)
      }
      const providerOptions: Record<string, unknown> = details.options ?? {}
      const provider_id = feedProviderKey(identifier, details.id)
      if (registrations.has(provider_id)) {
        throw new Error(
          `[feed] The feed "${provider_id}" is registered more than once. ` +
            `Give each registration of "${identifier}" its own id.`
        )
      }

      const instance = readIntegrationId(provider_id, providerOptions)
      const integration_id = instance ? linkedIntegrationKey(identifier, instance) : null
      if (
        integration_id &&
        [...registrations.values()].some((other) => other.integration_id === integration_id)
      ) {
        throw new Error(`[feed] The integration "${integration_id}" is linked to more than one feed.`)
      }

      registrations.set(provider_id, {
        provider_id,
        identifier,
        instance_id: details.id || DEFAULT_INSTANCE_ID,
        integration_id,
        integration_instance_id: instance,
        provider: new klass({ logger: container.resolve("logger") }, providerOptions),
      })
    },
  })
}
