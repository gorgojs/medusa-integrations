import { StepResponse } from "@medusajs/framework/workflows-sdk"
import type { IcmlOffer } from "@gorgo/medusa-feed-retailcrm/types"
import { buildFeedItemsWorkflow } from "@gorgo/medusa-feed/workflows"

/**
 * Project hook for the generation specs: sets a vendor and a VAT rate on every offer, so
 * the specs can check that a hook reaches the file. The hook runs for every feed format,
 * so it checks `identifier` first. Medusa loads `src/workflows` of the test app by itself.
 */
buildFeedItemsWorkflow.hooks.setItems(async ({ identifier, products, items }) => {
  if (identifier !== "retailcrm-feed") {
    return new StepResponse({ items })
  }

  // `generation.spec.ts` checks how many products a page holds.
  ;(globalThis as any).feedPageSizes?.push(products.length)

  // `regeneration.spec.ts` sets this to make a generation fail halfway.
  if (process.env.RETAILCRM_TEST_HOOK_FAIL) {
    throw new Error("hook failed on purpose")
  }

  return new StepResponse({
    items: (items as IcmlOffer[]).map((offer) => ({
      ...offer,
      vendor: "Gorgo Test Vendor",
      vatRate: "20",
    })),
  })
})
