import {
  createHook,
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import type { CatalogProduct } from "../types/catalog"
import { itemsResultGuard, type SetItemsResult } from "../utils/hook-result"

export const buildFeedItemsWorkflowId = "feed-build-items-workflow"

export type BuildFeedItemsWorkflowInput = {
  /** The format, e.g. `retailcrm-feed`. The hook runs for every format. */
  identifier: string
  feed_id: string
  settings: Record<string, unknown>
  /** The page of products the items were built from. */
  products: CatalogProduct[]
  /** The items the feed will write for these products. */
  items: unknown[]
}

/**
 * Runs once per page of products, between building the items and writing them.
 *
 * @property hooks.setItems - Gets the page's `products` and the `items` built
 * from them. Return `new StepResponse({ items })` to write other items. Medusa
 * takes one handler per hook, so check `identifier` when the store has several formats.
 */
export const buildFeedItemsWorkflow = createWorkflow(
  buildFeedItemsWorkflowId,
  (input: BuildFeedItemsWorkflowInput) => {
    const setItems = createHook<"setItems", BuildFeedItemsWorkflowInput, SetItemsResult>(
      "setItems",
      input,
      { resultValidator: itemsResultGuard }
    )

    const items = transform(
      { input, result: setItems.getResult() },
      ({ input, result }): unknown[] => result?.items ?? input.items
    )

    return new WorkflowResponse(items, { hooks: [setItems] })
  }
)
