import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { isScheduledNow } from "../../lib/due"
import type { FeedDTO } from "../../types/feed"
import { resolveFeedService } from "../../utils/feed-service"

export type GetDueFeedsStepInput = {
  /** Feeds to run whatever their schedule; empty runs the due ones. */
  ids: string[]
}

export const getDueFeedsStep = createStep(
  "feed-get-due-step",
  async ({ ids }: GetDueFeedsStepInput, { container }) => {
    const service = resolveFeedService(container)
    if (ids.length) {
      const feeds = (await service.listFeeds({ id: ids })) as FeedDTO[]
      return new StepResponse(feeds.map(({ id }) => id))
    }
    const now = new Date()
    const feeds = (await service.listFeeds({ is_active: true })) as FeedDTO[]
    return new StepResponse(
      feeds.filter((feed) => isScheduledNow(service, feed, now)).map(({ id }) => id)
    )
  }
)
