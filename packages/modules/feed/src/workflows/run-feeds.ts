import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import { deleteFeedFilesStep } from "./steps/delete-feed-files"
import { generateFeedsStep } from "./steps/generate-feeds"
import { getDueFeedsStep } from "./steps/get-due-feeds"
import { syncLinkedFeedsStep } from "./steps/sync-linked-feeds"

export type RunFeedsWorkflowInput = {
  /** Feeds to generate now; empty generates the active feeds that are due. */
  ids: string[]
}

/**
 * Generates feeds: the given ones, or the active ones whose schedule has
 * passed. Each feed is generated and saved under its own lock, so two runs never
 * write the same feed at once. Returns a result per feed: `generated`, `failed` or `busy`.
 */
export const runFeedsWorkflow = createWorkflow(
  "feed-run-workflow",
  (input: RunFeedsWorkflowInput) => {
    const synced = syncLinkedFeedsStep({})
    deleteFeedFilesStep(
      transform({ synced }, ({ synced }) => synced.removed_file_keys)
    )

    const ids = getDueFeedsStep({ ids: input.ids })
    const results = generateFeedsStep(
      transform({ input, ids }, ({ input, ids }) => ({ ids, scheduled: !input.ids.length }))
    )
    return new WorkflowResponse(results)
  }
)
