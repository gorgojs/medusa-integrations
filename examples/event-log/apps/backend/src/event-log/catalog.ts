import { defineEvents } from "@gorgo/medusa-event-log"
import en from "./i18n/en.json"
import ru from "./i18n/ru.json"

/**
 * What the store's own code writes to the event log.
 *
 * A catalog is optional: an event without one is still stored and shown with its raw message and
 * attributes. With one, Admin shows a readable name and message, renders each attribute by its type,
 * links `entity` attributes to the order page and offers `facet` attributes as filters.
 *
 * Labels and messages are i18n keys. Admin reads them from `src/admin/i18n`, readers outside Admin
 * from `translations`.
 */

const K = "store.eventLog"
const event = (id: string) => ({ label: `${K}.events.${id}.label`, message: `${K}.events.${id}.message` })
const label = (key: string) => `${K}.attributes.${key}`

export const translations = { en, ru }

const orderReview = {
  order_id: { type: "entity", entity: "order", label: label("order_id"), facet: true },
  display_id: { type: "code", label: label("display_id") },
  total: { type: "number", label: label("total") },
  currency: { type: "code", label: label("currency"), facet: true },
  items: { type: "count", label: label("items") },
} as const

/**
 * The store's own review of a placed order (`src/subscribers/order-placed.ts`). Medusa's
 * `order.placed` itself is written by the journal's bridge under `medusa`; this is what only the
 * store knows: whether its rules let the order through.
 */
export const orderEvents = defineEvents({
  "order.review.approved": {
    ...event("orderReviewApproved"),
    level: "info",
    attributes: orderReview,
  },
  "order.review.required": {
    ...event("orderReviewRequired"),
    level: "warn",
    attributes: {
      ...orderReview,
      reason: { type: "code", label: label("reason"), facet: true },
    },
  },
})

export const loyaltyEvents = defineEvents({
  "loyalty.customers.recalculated": {
    ...event("customersRecalculated"),
    attributes: {
      customers: { type: "count", label: label("customers") },
      skipped: { type: "count", label: label("skipped"), facet: true },
    },
  },
})
