import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { validateFeedSettingsDraft } from "../lib/descriptor/schema"
import { requireOwnRegistration } from "../lib/feed-rules"
import type { FeedDTO } from "../types/feed"
import { resolveFeedService } from "../utils/feed-service"

export type CreateFeedInput = {
  /** `fd_<identifier>_<id>` of a registration that is not linked to an integration. */
  provider_id: string
  title: string
  file_name: string
  is_active?: boolean
  schedule?: number
  /** May be incomplete: the feed is generated once the required ones are filled in. */
  settings?: Record<string, unknown> | null
}

export const createFeedsStep = createStep(
  "feed-create-step",
  async (input: CreateFeedInput[], { container }) => {
    const service = resolveFeedService(container)
    const data = input.map((feed) => {
      const { options } = requireOwnRegistration(service, feed.provider_id).provider.descriptor
      return feed.settings
        ? { ...feed, settings: validateFeedSettingsDraft(options, feed.settings) }
        : feed
    })
    const created = (await service.createFeeds(data as any)) as unknown as FeedDTO[]
    return new StepResponse(
      created,
      created.map((feed) => feed.id)
    )
  },
  async (ids, { container }) => {
    if (!ids?.length) {
      return
    }
    await resolveFeedService(container).deleteFeeds(ids)
  }
)

/** Creates feeds that keep their settings in this module. */
export const createFeedsWorkflow = createWorkflow(
  "feed-create-workflow",
  (input: CreateFeedInput[]) => {
    const created = createFeedsStep(input)
    return new WorkflowResponse(created)
  }
)
