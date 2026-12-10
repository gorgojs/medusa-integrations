import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { RETAILCRM_FEED_MODULE } from "../../modules/retailcrm-feed"
import type RetailcrmFeedModuleService from "../../modules/retailcrm-feed/service"
import type { RetailcrmFeedDTO, RetailcrmFeedRunResult } from "../../types/feed"

type FeedRunState = Pick<
  RetailcrmFeedDTO,
  "id" | "file_key" | "last_export_at" | "last_error" | "last_error_at"
>

export type SaveRetailcrmFeedResultsStepOutput = {
  /** Files to delete: the feeds' previous files and files of feeds deleted mid-run. */
  stale_file_keys: string[]
}

/**
 * Records each run on its feed: a generated feed gets the new file key and
 * `last_export_at` and loses its error, a failed one keeps its file and gets
 * the error. A feed deleted while it was generated gets nothing, and its new
 * file is marked for deletion.
 */
export const saveRetailcrmFeedResultsStep = createStep(
  "retailcrm-feed-save-results-step",
  async (results: RetailcrmFeedRunResult[], { container }) => {
    const service = container.resolve<RetailcrmFeedModuleService>(
      RETAILCRM_FEED_MODULE
    )
    const now = new Date()
    const relevant = results.filter((result) => result.status !== "busy")
    if (!relevant.length) {
      return new StepResponse<SaveRetailcrmFeedResultsStepOutput, FeedRunState[]>(
        { stale_file_keys: [] },
        []
      )
    }

    const existing = (await service.listRetailcrmFeeds({
      id: relevant.map((result) => result.id),
    })) as RetailcrmFeedDTO[]
    const existingIds = new Set(existing.map((feed) => feed.id))

    const updates: Record<string, unknown>[] = []
    const stale: string[] = []
    for (const result of relevant) {
      if (!existingIds.has(result.id)) {
        if (result.status === "generated") {
          stale.push(result.file_key)
        }
        continue
      }
      if (result.status === "generated") {
        updates.push({
          id: result.id,
          file_key: result.file_key,
          last_export_at: now,
          last_error: null,
          last_error_at: null,
        })
        if (result.previous_file_key && result.previous_file_key !== result.file_key) {
          stale.push(result.previous_file_key)
        }
      } else if (result.status === "failed") {
        updates.push({
          id: result.id,
          last_error: result.error,
          last_error_at: now,
        })
      }
    }

    if (updates.length) {
      await service.updateRetailcrmFeeds(updates as any)
    }

    const previous: FeedRunState[] = existing.map((feed) => ({
      id: feed.id,
      file_key: feed.file_key,
      last_export_at: feed.last_export_at,
      last_error: feed.last_error,
      last_error_at: feed.last_error_at,
    }))
    return new StepResponse({ stale_file_keys: stale }, previous)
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
