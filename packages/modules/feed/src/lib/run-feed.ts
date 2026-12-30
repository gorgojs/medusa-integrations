import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import type { FeedDTO, FeedRunResult } from "../types/feed"
import { errorMessage } from "../utils/error-message"
import { resolveFeedService } from "../utils/feed-service"
import { deleteFeedFiles } from "./delete-files"
import { isScheduledNow } from "./due"
import { generateFeed } from "./generate"

/**
 * Generates one feed and records the run on it. The caller holds the feed's
 * lock, so the feed is read here and not before: another run may have just
 * changed it. Returns `null` when there is nothing left to do.
 *
 * A failed run keeps the feed's file and leaves no new one behind.
 */
export const runFeed = async (
  container: MedusaContainer,
  id: string,
  { scheduled }: { scheduled: boolean }
): Promise<FeedRunResult | null> => {
  const service = resolveFeedService(container)
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const read = async () => ((await service.listFeeds({ id })) as FeedDTO[]).at(0)

  const feed = await read()
  if (!feed || (scheduled && !isScheduledNow(service, feed, new Date()))) {
    return null
  }

  let newKey: string | null = null
  try {
    const generated = await generateFeed(container, feed, service.findFeedRegistration(feed))
    newKey = generated.file_key

    // The feed may have been deleted while its file was being written.
    const current = await read()
    if (current) {
      await service.updateFeeds([
        {
          id,
          file_key: newKey,
          last_export_at: new Date(),
          last_error: null,
          last_error_at: null,
        },
      ] as any)
    }
    await deleteFeedFiles(container, [current ? current.file_key : newKey])
    return {
      id,
      status: "generated",
      previous_file_key: current?.file_key ?? null,
      ...generated,
    }
  } catch (error) {
    const message = errorMessage(error)
    logger.error(`[feed] Feed ${id} failed: ${message}`)
    await deleteFeedFiles(container, [newKey])
    try {
      if (await read()) {
        await service.updateFeeds([
          { id, last_error: message, last_error_at: new Date() },
        ] as any)
      }
    } catch (saveError) {
      logger.error(`[feed] Feed ${id}: could not save the error: ${errorMessage(saveError)}`)
    }
    return { id, status: "failed", error: message }
  }
}
