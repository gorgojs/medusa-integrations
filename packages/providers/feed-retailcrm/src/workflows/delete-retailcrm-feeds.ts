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

export type DeleteRetailcrmFeedsWorkflowInput = { ids: string[] }

export const deleteRetailcrmFeedsStep = createStep(
  "retailcrm-feed-delete-step",
  async (ids: string[], { container }) => {
    const service = container.resolve<RetailcrmFeedModuleService>(
      RETAILCRM_FEED_MODULE
    )
    const feeds = (await service.listRetailcrmFeeds({ id: ids })) as RetailcrmFeedDTO[]
    const deleted = feeds.map((feed) => feed.id)
    if (deleted.length) {
      await service.softDeleteRetailcrmFeeds(deleted)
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
    const service = container.resolve<RetailcrmFeedModuleService>(
      RETAILCRM_FEED_MODULE
    )
    await service.restoreRetailcrmFeeds(deleted)
  }
)

/**
 * Deletes feeds and their files.
 */
export const deleteRetailcrmFeedsWorkflow = createWorkflow(
  "retailcrm-feed-delete-workflow",
  (input: DeleteRetailcrmFeedsWorkflowInput) => {
    const deleted = deleteRetailcrmFeedsStep(input.ids)
    deleteRetailcrmFeedFilesStep(
      transform({ deleted }, ({ deleted }) => deleted.file_keys)
    )
    return new WorkflowResponse(
      transform({ deleted }, ({ deleted }) => deleted.ids)
    )
  }
)
