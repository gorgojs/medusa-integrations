import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { RETAILCRM_FEED_MODULE } from "../modules/retailcrm-feed"
import type RetailcrmFeedModuleService from "../modules/retailcrm-feed/service"
import type { RetailcrmFeedDTO } from "../types/feed"
import { deleteRetailcrmFeedFilesStep } from "./steps/delete-retailcrm-feed-files"

export type DeleteRetailcrmFeedFileWorkflowInput = { ids: string[] }

type FileState = Pick<RetailcrmFeedDTO, "id" | "file_key" | "last_export_at">

export const clearRetailcrmFeedFileStep = createStep(
  "retailcrm-feed-clear-file-step",
  async (ids: string[], { container }) => {
    const service = container.resolve<RetailcrmFeedModuleService>(
      RETAILCRM_FEED_MODULE
    )
    const feeds = (await service.listRetailcrmFeeds({ id: ids })) as RetailcrmFeedDTO[]
    const withFile = feeds.filter((feed) => feed.file_key)
    if (withFile.length) {
      await service.updateRetailcrmFeeds(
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
    const service = container.resolve<RetailcrmFeedModuleService>(
      RETAILCRM_FEED_MODULE
    )
    await service.updateRetailcrmFeeds(previous as any)
  }
)

/**
 * Deletes the feeds' files and clears `file_key` and `last_export_at`, so the
 * public link answers 404 until the next generation.
 */
export const deleteRetailcrmFeedFileWorkflow = createWorkflow(
  "retailcrm-feed-delete-file-workflow",
  (input: DeleteRetailcrmFeedFileWorkflowInput) => {
    const fileKeys = clearRetailcrmFeedFileStep(input.ids)
    deleteRetailcrmFeedFilesStep(fileKeys)
    return new WorkflowResponse(
      transform({ input }, ({ input }) => input.ids)
    )
  }
)
