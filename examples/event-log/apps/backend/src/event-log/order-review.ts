/**
 * The store's rules for a placed order: a large total or many items sends it to a manual review.
 * Medusa knows nothing of them, so the journal's bridge cannot write their result; the store's
 * subscriber does.
 */

/** Totals above these, in the currency's units, need a review. */
const REVIEW_TOTAL: Record<string, number> = { RUB: 50_000, EUR: 500, USD: 500 }
const REVIEW_ITEMS = 5

export type OrderReview = { required: false } | { required: true; reason: "high_total" | "many_items" }

export function reviewOrder({ total, currency, items }: { total: number; currency: string; items: number }): OrderReview {
  const limit = REVIEW_TOTAL[currency.toUpperCase()]
  if (limit !== undefined && total > limit) return { required: true, reason: "high_total" }
  if (items >= REVIEW_ITEMS) return { required: true, reason: "many_items" }
  return { required: false }
}
