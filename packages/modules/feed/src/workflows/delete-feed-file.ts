import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import type { FeedDTO } from "../types/feed"
import { resolveFeedService } from "../utils/feed-service"
import { deleteFeedFilesStep } from "./steps/delete-feed-files"

export type DeleteFeedFileWorkflowInput = { ids: string[] }

type FileState = Pick<FeedDTO, "id" | "file_key" | "last_export_at">

export const clearFeedFileStep = createStep(
  "feed-clear-file-step",
  async (ids: string[], { container }) => {
    const service = resolveFeedService(container)
    const feeds = (await service.listFeeds({ id: ids })) as FeedDTO[]
    const withFile = feeds.filter((feed) => feed.file_key)
    if (withFile.length) {
      await service.updateFeeds(
        withFile.map((feed) => ({
          id: feed.id,
          file_key: null,
          last_export_at: null,
        })) as any
      )
    }
    const previous: FileState[] = withFile.map((feed) => ({
      id: feed.id,
      file_key: feed.file_key,
      last_export_at: feed.last_export_at,
    }))
    return new StepResponse(
      withFile.map((feed) => feed.file_key as string),
      previous
    )
  },
  async (previous, { container }) => {
    if (!previous?.length) {
      return
    }
    const service = resolveFeedService(container)
    await service.updateFeeds(previous as any)
  }
)

/**
 * Deletes the feeds' files and clears `file_key` and `last_export_at`, so the
 * public link answers 404 until the next generation.
 */
export const deleteFeedFileWorkflow = createWorkflow(
  "feed-delete-file-workflow",
  (input: DeleteFeedFileWorkflowInput) => {
    const fileKeys = clearFeedFileStep(input.ids)
    deleteFeedFilesStep(fileKeys)
    return new WorkflowResponse(
      transform({ input }, ({ input }) => input.ids)
    )
  }
)
