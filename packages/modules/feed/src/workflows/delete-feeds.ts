import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import type { FeedDTO } from "../types/feed"
import { assertNotLinked } from "../lib/feed-rules"
import { resolveFeedService } from "../utils/feed-service"
import { deleteFeedFilesStep } from "./steps/delete-feed-files"

export type DeleteFeedsWorkflowInput = { ids: string[] }

export const deleteFeedsStep = createStep(
  "feed-delete-step",
  async (ids: string[], { container }) => {
    const service = resolveFeedService(container)
    const feeds = (await service.listFeeds({ id: ids })) as FeedDTO[]
    for (const feed of feeds) {
      assertNotLinked(service, feed, "be deleted")
    }
    const deleted = feeds.map((feed) => feed.id)
    if (deleted.length) {
      await service.softDeleteFeeds(deleted)
    }
    return new StepResponse(
      {
        ids: deleted,
        file_keys: feeds.flatMap((feed) => (feed.file_key ? [feed.file_key] : [])),
      },
      deleted
    )
  },
  async (deleted, { container }) => {
    if (!deleted?.length) {
      return
    }
    const service = resolveFeedService(container)
    await service.restoreFeeds(deleted)
  }
)

/**
 * Deletes feeds and their files. A linked feed is deleted with its integration.
 */
export const deleteFeedsWorkflow = createWorkflow(
  "feed-delete-workflow",
  (input: DeleteFeedsWorkflowInput) => {
    const deleted = deleteFeedsStep(input.ids)
    deleteFeedFilesStep(
      transform({ deleted }, ({ deleted }) => deleted.file_keys)
    )
    return new WorkflowResponse(
      transform({ deleted }, ({ deleted }) => deleted.ids)
    )
  }
)
