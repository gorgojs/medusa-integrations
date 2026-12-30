import type { AbstractFeedProvider } from "../../../types/provider"

export const DEFAULT_INSTANCE_ID = "default"

/** Container key of the registrations inside the module. */
export const FEED_REGISTRATIONS_KEY = "feedRegistrations"

/** One entry of the plugin's `options.providers`. */
export type FeedRegistration = {
  /** `fd_<identifier>_<instance_id>`, stored with each feed. */
  provider_id: string
  identifier: string
  instance_id: string
  /** The integration the feed takes its settings from; `null` when the module stores them. */
  integration_id: string | null
  integration_instance_id: string | null
  provider: AbstractFeedProvider<any, any>
}

export const feedProviderKey = (identifier: string, id?: string | null): string =>
  `fd_${identifier}_${id || DEFAULT_INSTANCE_ID}`

/** The key the Integration Module stores the same identifier and id under. */
export const linkedIntegrationKey = (identifier: string, id: string): string =>
  `int_${identifier}_${id}`
