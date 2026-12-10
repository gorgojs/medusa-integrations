import {
  createHook,
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import type { CatalogProduct, IcmlOffer } from "../lib/icml"
import type { RetailcrmFeedSettings } from "../types/settings"
import { offersResultGuard, type SetOffersResult } from "../utils/hook-result"

export const buildRetailcrmFeedOffersWorkflowId =
  "retailcrm-feed-build-offers-workflow"

export type BuildRetailcrmFeedOffersWorkflowInput = {
  feed_id: string
  settings: RetailcrmFeedSettings
  /** The page of products the offers were built from. */
  products: CatalogProduct[]
  /** The offers the feed will write for these products. */
  offers: IcmlOffer[]
}

export type { SetOffersResult }

/**
 * Runs once per page of products during generation, between building the
 * offers and writing them.
 *
 * @property hooks.setOffers - Gets the page's `products` (with the fields
 * the feed reads) and the `offers` built from them. Return
 * `new StepResponse({ offers })` to write other offers: add params, a vendor
 * or a purchase price, drop or add offers. Values are cut to the ICML limits
 * when written, and an offer the writer cannot write is skipped with a
 * warning. Keep `productActivity` the same on every offer of a product.
 */
export const buildRetailcrmFeedOffersWorkflow = createWorkflow(
  buildRetailcrmFeedOffersWorkflowId,
  (input: BuildRetailcrmFeedOffersWorkflowInput) => {
    const setOffers = createHook<
      "setOffers",
      BuildRetailcrmFeedOffersWorkflowInput,
      SetOffersResult
    >("setOffers", input, {
      resultValidator: offersResultGuard,
    })

    const offers = transform(
      { input, result: setOffers.getResult() },
      ({ input, result }): IcmlOffer[] => result?.offers ?? input.offers
    )

    return new WorkflowResponse(offers, { hooks: [setOffers] })
  }
)
