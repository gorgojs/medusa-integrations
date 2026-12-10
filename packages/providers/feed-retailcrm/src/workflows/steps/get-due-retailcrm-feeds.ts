import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { RETAILCRM_FEED_MODULE } from "../../modules/retailcrm-feed"
import type RetailcrmFeedModuleService from "../../modules/retailcrm-feed/service"
import type { RetailcrmFeedDTO } from "../../types/feed"

export type GetDueRetailcrmFeedsStepInput = {
  /** Feeds to run whatever their schedule; empty runs the due ones. */
  ids: string[]
  now?: Date
}

const MINUTE = 60 * 1000

/**
 * A feed is due when it is active and its schedule has passed since the
 * last run, successful or not, so a failing feed is retried on its schedule
 * and not every minute.
 */
export const isRetailcrmFeedDue = (feed: RetailcrmFeedDTO, now: Date): boolean => {
  if (!feed.is_active) {
    return false
  }
  const lastRun = Math.max(
    feed.last_export_at ? new Date(feed.last_export_at).getTime() : 0,
    feed.last_error_at ? new Date(feed.last_error_at).getTime() : 0
  )
  return now.getTime() - lastRun >= feed.schedule * MINUTE
}

export const getDueRetailcrmFeedsStep = createStep(
  "retailcrm-feed-get-due-step",
  async ({ ids, now }: GetDueRetailcrmFeedsStepInput, { container }) => {
    const service = container.resolve<RetailcrmFeedModuleService>(
      RETAILCRM_FEED_MODULE
    )

    if (ids.length) {
      const feeds = (await service.listRetailcrmFeeds({
        id: ids,
      })) as RetailcrmFeedDTO[]
      return new StepResponse(feeds)
    }

    const at = now ?? new Date()
    const feeds = (await service.listRetailcrmFeeds({
      is_active: true,
    })) as RetailcrmFeedDTO[]
    return new StepResponse(feeds.filter((feed) => isRetailcrmFeedDue(feed, at)))
  }
)
