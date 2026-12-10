import { MedusaError } from "@medusajs/framework/utils"

import type { IcmlOffer } from "../lib/icml"

export type SetOffersResult = { offers: IcmlOffer[] }

const isOfferLike = (value: unknown): boolean => {
  if (!value || typeof value !== "object") {
    return false
  }
  const { id, productId } = value as Record<string, unknown>
  return (
    typeof id === "string" &&
    id.length > 0 &&
    typeof productId === "string" &&
    productId.length > 0
  )
}

/**
 * `resultValidator` for the `setOffers` hook. Medusa calls it only when a
 * handler is registered, with what the handler put in its `StepResponse`. A
 * handler that returned a plain object or nothing arrives here as
 * `undefined`; without this check the feed would silently keep the offers the
 * handler meant to change.
 *
 * Only the shape is checked here: `offers` is an array of objects with a
 * string `id` and `productId`. Limits and formats are the writer's job, and
 * it skips an offer it cannot write instead of failing the whole feed.
 */
export const offersResultGuard = {
  parse(value: unknown): SetOffersResult {
    const offers =
      value && typeof value === "object"
        ? (value as Record<string, unknown>).offers
        : undefined

    if (!Array.isArray(offers)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "buildRetailcrmFeedOffersWorkflow.hooks.setOffers handler must return new StepResponse({ offers }) with an array under offers"
      )
    }

    const bad = offers.findIndex((offer) => !isOfferLike(offer))
    if (bad !== -1) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `buildRetailcrmFeedOffersWorkflow.hooks.setOffers handler returned offers[${bad}] without a string id and productId`
      )
    }

    return value as SetOffersResult
  },
}
