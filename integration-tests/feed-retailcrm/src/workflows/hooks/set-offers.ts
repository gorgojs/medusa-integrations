import { StepResponse } from "@medusajs/framework/workflows-sdk"
import { buildRetailcrmFeedOffersWorkflow } from "@gorgo/medusa-feed-retailcrm/workflows"

/**
 * Project hook for the generation specs: sets a vendor and a VAT rate on every offer, so
 * the specs can check that a hook reaches the file. Medusa loads `src/workflows` of the
 * test app by itself.
 */
buildRetailcrmFeedOffersWorkflow.hooks.setOffers(async ({ offers }) => {
  // `regeneration.spec.ts` sets this to make a generation fail halfway.
  if (process.env.RETAILCRM_TEST_HOOK_FAIL) {
    throw new Error("hook failed on purpose")
  }

  return new StepResponse({
    offers: offers.map((offer) => ({
      ...offer,
      vendor: "Gorgo Test Vendor",
      vatRate: "20",
    })),
  })
})
