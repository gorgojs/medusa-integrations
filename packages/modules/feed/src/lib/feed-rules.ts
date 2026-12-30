import { MedusaError } from "@medusajs/framework/utils"

import type FeedModuleService from "../modules/feed/service"
import type { FeedDTO } from "../types/feed"

type Settings = Record<string, unknown>

const notAllowed = (message: string) => new MedusaError(MedusaError.Types.NOT_ALLOWED, message)

/** Refuses to change a feed whose settings live in the Integration Module. */
export const assertNotLinked = (service: FeedModuleService, feed: FeedDTO, action: string) => {
  const integration = service.findFeedRegistration(feed)?.integration_id
  if (integration) {
    throw notAllowed(
      `The feed ${feed.id} is set up in the integration "${integration}" and can only ${action} there`
    )
  }
}

/** The registration a new feed may use: a registered one that keeps its settings here. */
export const requireOwnRegistration = (service: FeedModuleService, providerId: string) => {
  const registration = service.getFeedRegistration(providerId)
  if (!registration) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `The feed provider "${providerId}" is not registered`
    )
  }
  if (registration.integration_id) {
    throw notAllowed(
      `The feed provider "${providerId}" is set up in the Integration Module, as "${registration.integration_id}"`
    )
  }
  return registration
}

export const notRegistered = ({ provider_id }: Pick<FeedDTO, "provider_id">) =>
  notAllowed(`The feed provider "${provider_id}" is not registered in this mode`)

/** The registration that serves a feed; its settings cannot be checked without one. */
export const requireRegistration = (service: FeedModuleService, feed: FeedDTO) => {
  const registration = service.findFeedRegistration(feed)
  if (!registration) {
    throw notRegistered(feed)
  }
  return registration
}

/**
 * Settings that replace the stored ones. Medusa merges JSON columns on update,
 * so a key to clear has to be written as `null`.
 */
export const replaceSettings = (keys: string[], settings: Settings): Settings => ({
  ...Object.fromEntries(keys.map((key) => [key, null])),
  ...settings,
})
