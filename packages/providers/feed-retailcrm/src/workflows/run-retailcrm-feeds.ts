import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { deleteRetailcrmFeedFilesStep } from "./steps/delete-retailcrm-feed-files"
import { generateRetailcrmFeedsStep } from "./steps/generate-retailcrm-feeds"
import { getDueRetailcrmFeedsStep } from "./steps/get-due-retailcrm-feeds"
import { saveRetailcrmFeedResultsStep } from "./steps/save-retailcrm-feed-results"

export type RunRetailcrmFeedsWorkflowInput = {
  /** Feeds to generate now; empty generates the active feeds that are due. */
  ids: string[]
}

/**
 * Generates RetailCRM ICML feeds: the given ones, or the active ones whose
 * schedule has passed. Each feed is generated under its own lock, so two
 * runs never write the same feed at once. Returns a result per feed:
 * `generated`, `failed` or `busy`.
 */
export const runRetailcrmFeedsWorkflow = createWorkflow(
  "retailcrm-feed-run-workflow",
  (input: RunRetailcrmFeedsWorkflowInput) => {
    const feeds = getDueRetailcrmFeedsStep({ ids: input.ids })
    const results = generateRetailcrmFeedsStep(feeds)
    const saved = saveRetailcrmFeedResultsStep(results)
    deleteRetailcrmFeedFilesStep(
      transform({ saved }, ({ saved }) => saved.stale_file_keys)
    )
    return new WorkflowResponse(results)
  }
)
