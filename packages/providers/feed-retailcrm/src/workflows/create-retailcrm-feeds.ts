import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { RETAILCRM_FEED_MODULE } from "../modules/retailcrm-feed"
import type RetailcrmFeedModuleService from "../modules/retailcrm-feed/service"
import type { RetailcrmFeedDTO } from "../types/feed"
import type { RetailcrmFeedSettings } from "../types/settings"

export type CreateRetailcrmFeedInput = {
  title: string
  file_name: string
  is_active?: boolean
  schedule?: number
  settings?: Partial<RetailcrmFeedSettings> | null
}

export const createRetailcrmFeedsStep = createStep(
  "retailcrm-feed-create-step",
  async (input: CreateRetailcrmFeedInput[], { container }) => {
    const service = container.resolve<RetailcrmFeedModuleService>(
      RETAILCRM_FEED_MODULE
    )
    const created = (await service.createRetailcrmFeeds(
      input as any
    )) as unknown as RetailcrmFeedDTO[]
    return new StepResponse(
      created,
      created.map((feed) => feed.id)
    )
  },
  async (ids, { container }) => {
    if (!ids?.length) {
      return
    }
    const service = container.resolve<RetailcrmFeedModuleService>(
      RETAILCRM_FEED_MODULE
    )
    await service.deleteRetailcrmFeeds(ids)
  }
)

export const createRetailcrmFeedsWorkflow = createWorkflow(
  "retailcrm-feed-create-workflow",
  (input: CreateRetailcrmFeedInput[]) => {
    const created = createRetailcrmFeedsStep(input)
    return new WorkflowResponse(created)
  }
)
