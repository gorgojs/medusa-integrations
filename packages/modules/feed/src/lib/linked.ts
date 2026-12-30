import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import {
  DEFAULT_INSTANCE_ID,
  linkedIntegrationKey,
  type FeedRegistration,
} from "../modules/feed/utils"
import type { FeedDTO } from "../types/feed"
import { errorMessage } from "../utils/error-message"
import { splitLinkedSettings } from "./descriptor/linked"
import { parseFeedSettings } from "./descriptor/schema"

/** Container key of the Integration Module, which is optional and never imported. */
const INTEGRATION_MODULE = "integration"

/** The part of the Integration Module's service this module relies on. */
type IntegrationReader = {
  hasProviderId(providerId: string): boolean
  findByProviderId(providerId: string): Promise<unknown>
  getResolvedOptions(
    identifier: string,
    instanceId?: string | null
  ): Promise<{ options: Record<string, unknown> } | null>
}

type Container = Pick<MedusaContainer, "resolve">

/** A store may have a module of its own under the same key, so the methods are checked. */
const isIntegrationReader = (service: unknown): service is IntegrationReader =>
  (["hasProviderId", "findByProviderId", "getResolvedOptions"] as const).every(
    (method) => typeof (service as IntegrationReader | undefined)?.[method] === "function"
  )

const resolveIntegrationReader = (container: Container): IntegrationReader | undefined => {
  const service = container.resolve(INTEGRATION_MODULE, { allowUnregistered: true })
  return isIntegrationReader(service) ? service : undefined
}

/** Why a linked registration cannot work with this config, or `null`. */
export const linkedFeedProblem = (
  container: Container,
  { provider_id, integration_id }: FeedRegistration
): string | null => {
  if (!integration_id) {
    return null
  }
  const integrations = resolveIntegrationReader(container)
  if (!integrations) {
    return `The feed "${provider_id}" takes its settings from "${integration_id}", but the Integration Module is not installed`
  }
  try {
    return integrations.hasProviderId(integration_id)
      ? null
      : `The feed "${provider_id}" takes its settings from an integration, but "${integration_id}" is not registered in the Integration Module`
  } catch (error) {
    // One broken integration provider makes this call fail for all of them.
    return `The feed "${provider_id}" takes its settings from "${integration_id}", but the Integration Module cannot be read: ${errorMessage(error)}`
  }
}

export type LinkedFeedState =
  | { status: "unavailable"; error: string }
  | { status: "deleted" }
  | { status: "disabled" }
  | { status: "ready"; file_name: string; schedule: number; settings: Record<string, unknown> }

/** What the Integration Module says about a linked registration. */
export const readLinkedFeedState = async (
  container: Container,
  registration: FeedRegistration
): Promise<LinkedFeedState> => {
  const error = linkedFeedProblem(container, registration)
  if (error) {
    return { status: "unavailable", error }
  }
  const integrations = resolveIntegrationReader(container)!
  if (!(await integrations.findByProviderId(registration.integration_id!))) {
    return { status: "deleted" }
  }
  const resolved = await integrations.getResolvedOptions(
    registration.identifier,
    registration.integration_instance_id
  )
  return resolved
    ? { status: "ready", ...splitLinkedSettings(resolved.options) }
    : { status: "disabled" }
}

/**
 * The settings to generate a feed with, checked. They come from the place the
 * registration names, and never from the other one.
 */
export const resolveFeedSettings = async (
  container: Container,
  feed: FeedDTO,
  registration: FeedRegistration
): Promise<Record<string, unknown>> => {
  const { options } = registration.provider.descriptor
  if (!registration.integration_id) {
    return parseFeedSettings(options, feed.settings)
  }
  const state = await readLinkedFeedState(container, registration)
  if (state.status !== "ready") {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      state.status === "unavailable"
        ? state.error
        : `The integration "${registration.integration_id}" is disabled or not filled in`
    )
  }
  return parseFeedSettings(options, state.settings)
}

/** Problems already logged by this process: the check runs every minute. */
const reported = new Map<string, string>()

export const resetLinkedFeedReports = () => reported.clear()

export const reportOnce = (key: string, message: string | null, log: (message: string) => void) => {
  if (message === null) {
    reported.delete(key)
  } else if (reported.get(key) !== message) {
    reported.set(key, message)
    log(message)
  }
}

/**
 * Warns when a format is set up in the Integration Module too, but its feeds
 * are not linked to it: the merchant would fill in settings nobody reads.
 */
export const warnUnlinkedIntegrations = (
  container: Container,
  registrations: FeedRegistration[]
) => {
  const integrations = resolveIntegrationReader(container)
  if (!integrations) {
    return
  }
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const linked = new Set(registrations.map((registration) => registration.integration_id))
  for (const { provider_id, identifier, instance_id, integration_id } of registrations) {
    if (integration_id) {
      continue
    }
    const instance = [instance_id, DEFAULT_INSTANCE_ID].find((id) => {
      const key = linkedIntegrationKey(identifier, id)
      return !linked.has(key) && integrations.hasProviderId(key)
    })
    if (instance) {
      reportOnce(
        `unlinked:${provider_id}`,
        `[feed] "${linkedIntegrationKey(identifier, instance)}" is registered in the Integration Module, but the feed "${provider_id}" is not linked to it and ignores its settings. Add options: { id: "${instance}" } to the feed's registration to link them.`,
        (message) => logger.warn(message)
      )
    }
  }
}
