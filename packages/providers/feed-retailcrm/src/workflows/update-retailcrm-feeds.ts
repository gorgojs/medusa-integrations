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

export type UpdateRetailcrmFeedInput = {
  id: string
  title?: string
  file_name?: string
  is_active?: boolean
  schedule?: number
  settings?: Partial<RetailcrmFeedSettings> | null
}

const EDITABLE = ["title", "file_name", "is_active", "schedule", "settings"] as const

export const updateRetailcrmFeedsStep = createStep(
  "retailcrm-feed-update-step",
  async (input: UpdateRetailcrmFeedInput[], { container }) => {
    const service = container.resolve<RetailcrmFeedModuleService>(
      RETAILCRM_FEED_MODULE
    )
    const previous = (await service.listRetailcrmFeeds({
      id: input.map((feed) => feed.id),
    })) as RetailcrmFeedDTO[]
    const updated = (await service.updateRetailcrmFeeds(
      input as any
    )) as unknown as RetailcrmFeedDTO[]

    return new StepResponse(
      updated,
      previous.map((feed) => ({
        id: feed.id,
        ...Object.fromEntries(EDITABLE.map((key) => [key, feed[key]])),
      }))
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

export const updateRetailcrmFeedsWorkflow = createWorkflow(
  "retailcrm-feed-update-workflow",
  (input: UpdateRetailcrmFeedInput[]) => {
    const updated = updateRetailcrmFeedsStep(input)
    return new WorkflowResponse(updated)
  }
)
