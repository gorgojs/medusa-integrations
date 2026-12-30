import { MedusaError } from "@medusajs/framework/utils"

export type SetItemsResult = { items: unknown[] }

/**
 * `resultValidator` of the `setItems` hook. A handler that returned a plain
 * object or nothing arrives here as `undefined`; without this check the feed
 * would silently keep the items the handler meant to change.
 */
export const itemsResultGuard = {
  parse(value: unknown): SetItemsResult {
    if (!Array.isArray((value as SetItemsResult | undefined)?.items)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "buildFeedItemsWorkflow.hooks.setItems handler must return new StepResponse({ items }) with an array under items"
      )
    }
    return value as SetItemsResult
  },
}
