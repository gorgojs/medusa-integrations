import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import {
  readLinkedFeedState,
  reportOnce,
  warnUnlinkedIntegrations,
  type LinkedFeedState,
} from "../../lib/linked"
import type { FeedRegistration } from "../../modules/feed/utils"
import type { FeedDTO } from "../../types/feed"
import { errorMessage } from "../../utils/error-message"
import { resolveFeedService } from "../../utils/feed-service"

const changesFor = (
  state: Exclude<LinkedFeedState, { status: "deleted" }>,
  row: FeedDTO | undefined
): Partial<FeedDTO> => {
  switch (state.status) {
    case "ready":
      return {
        file_name: state.file_name,
        schedule: state.schedule,
        is_active: true,
        // An error of the generation itself stays: it sets the time of the next try.
        ...(row && !row.is_active && { last_error: null, last_error_at: null }),
      }
    case "disabled":
      return { is_active: false }
    case "unavailable":
      return {
        is_active: false,
        last_error: state.error,
        ...(row?.last_error !== state.error && { last_error_at: new Date() }),
      }
  }
}

/** Brings one linked feed in line with its integration; returns a file to delete. */
const syncFeed = async (
  container: MedusaContainer,
  registration: FeedRegistration
): Promise<string | null> => {
  const service = resolveFeedService(container)
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const { provider_id, integration_id } = registration

  const state = await readLinkedFeedState(container, registration)
  reportOnce(
    `link:${provider_id}`,
    state.status === "unavailable" ? state.error : null,
    (message) => logger.error(`[feed] ${message}`)
  )

  const [row] = (await service.listFeeds({ integration_id })) as FeedDTO[]
  if (state.status === "deleted") {
    if (row) {
      await service.softDeleteFeeds([row.id])
    }
    return row?.file_key ?? null
  }

  const changes: Partial<FeedDTO> = {
    // The registration may have got another `id`; the feed and its link stay.
    provider_id,
    ...changesFor(state, row),
  }
  if (!row) {
    if (state.status === "ready") {
      await service.createFeeds([{ integration_id, ...changes }] as any)
    }
    return null
  }
  const changed = Object.entries(changes).some(
    ([key, value]) => row[key as keyof FeedDTO] !== value
  )
  if (changed) {
    await service.updateFeeds([{ id: row.id, ...changes }] as any)
  }
  return null
}

/**
 * Before each run, copies the file name, the schedule and the switch of every
 * linked integration to its feed. Settings are not copied: the generation reads
 * them from the Integration Module.
 */
export const syncLinkedFeedsStep = createStep(
  { name: "feed-sync-linked-step", noCompensation: true },
  async (_input: Record<string, never>, { container }) => {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    const registrations = resolveFeedService(container).listFeedRegistrations()
    try {
      warnUnlinkedIntegrations(container, registrations)
    } catch (error) {
      // Only a hint is lost: feeds must run whatever state the Integration Module is in.
      logger.debug(`[feed] Could not look for integrations to link: ${errorMessage(error)}`)
    }

    const removed_file_keys: string[] = []
    for (const registration of registrations.filter((r) => r.integration_id)) {
      try {
        const fileKey = await syncFeed(container, registration)
        if (fileKey) {
          removed_file_keys.push(fileKey)
        }
      } catch (error) {
        // Another process may have just created the same row; the next run settles it.
        logger.warn(
          `feed-sync-linked-step: ${registration.provider_id}: ${errorMessage(error)}`
        )
      }
    }
    return new StepResponse({ removed_file_keys })
  },
  async () => {}
)
