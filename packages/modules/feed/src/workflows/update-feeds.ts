import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { validateFeedSettingsDraft } from "../lib/descriptor/schema"
import { assertNotLinked, replaceSettings, requireRegistration } from "../lib/feed-rules"
import type FeedModuleService from "../modules/feed/service"
import type { FeedDTO } from "../types/feed"
import { resolveFeedService } from "../utils/feed-service"

export type UpdateFeedInput = {
  id: string
  title?: string
  file_name?: string
  is_active?: boolean
  schedule?: number
  /** Replaces the stored settings as a whole. */
  settings?: Record<string, unknown> | null
}

const EDITABLE = ["title", "file_name", "is_active", "schedule", "settings"] as const
/** What the integration holds for a linked feed. */
const FROM_INTEGRATION = ["file_name", "is_active", "schedule", "settings"] as const

const checkedInput = (
  service: FeedModuleService,
  feed: FeedDTO,
  input: UpdateFeedInput
): UpdateFeedInput => {
  if (FROM_INTEGRATION.some((key) => input[key] !== undefined)) {
    assertNotLinked(service, feed, "be changed")
  }
  if (!input.settings) {
    return input
  }
  const { options } = requireRegistration(service, feed).provider.descriptor
  const settings = validateFeedSettingsDraft(options, input.settings)
  return { ...input, settings: replaceSettings(Object.keys(options), settings) }
}

export const updateFeedsStep = createStep(
  "feed-update-step",
  async (input: UpdateFeedInput[], { container }) => {
    const service = resolveFeedService(container)
    const previous = (await service.listFeeds({
      id: input.map((feed) => feed.id),
    })) as FeedDTO[]
    const byId = new Map(previous.map((feed) => [feed.id, feed]))
    const data = input.map((changes) => {
      const feed = byId.get(changes.id)
      return feed ? checkedInput(service, feed, changes) : changes
    })
    const updated = (await service.updateFeeds(data as any)) as unknown as FeedDTO[]

    const written = new Map(data.map((feed) => [feed.id, Object.keys(feed.settings ?? {})]))
    return new StepResponse(
      updated,
      previous.map((feed) => ({
        id: feed.id,
        ...Object.fromEntries(EDITABLE.map((key) => [key, feed[key]])),
        settings: feed.settings && replaceSettings(written.get(feed.id) ?? [], feed.settings),
      }))
    )
  },
  async (previous, { container }) => {
    if (!previous?.length) {
      return
    }
    await resolveFeedService(container).updateFeeds(previous as any)
  }
)

/** Updates feeds. A linked feed only takes a new title: the rest is set in its integration. */
export const updateFeedsWorkflow = createWorkflow(
  "feed-update-workflow",
  (input: UpdateFeedInput[]) => {
    const updated = updateFeedsStep(input)
    return new WorkflowResponse(updated)
  }
)
