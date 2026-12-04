import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getEventLogger } from "@gorgo/medusa-event-log"
import { orderEvents, translations } from "../event-log/catalog"
import { reviewOrder } from "../event-log/order-review"

/**
 * Runs the store's review rules on every placed order and writes the result under the source
 * `app:orders`: approved, or a warning that the order needs a manual review and why.
 *
 * `order.placed` itself reaches the journal through the bridge (`events` in medusa-config.ts,
 * source `medusa`). Store code writes what only the store knows, not Medusa's events again.
 *
 * The journal keeps ids and numbers, not the customer's name or address: it is read by everyone
 * with access to Admin and kept as long as the storage keeps it.
 */
export default async function orderPlaced({ event, container }: SubscriberArgs<{ id: string }>) {
  const log = getEventLogger(container, { app: "orders", label: "Orders", events: orderEvents, translations })

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [order],
  } = await query.graph({
    entity: "order",
    fields: ["id", "display_id", "total", "currency_code", "items.quantity"],
    filters: { id: event.data.id },
  })
  if (!order) return

  const facts = {
    order_id: order.id,
    display_id: String(order.display_id),
    total: Number(order.total),
    currency: order.currency_code.toUpperCase(),
    items: (order.items ?? []).reduce((sum, item) => sum + Number(item?.quantity ?? 0), 0),
  }
  const review = reviewOrder(facts)

  // Writing never throws and never waits for the storage: a storage that is down does not fail the order.
  if (review.required) {
    await log.event("order.review.required", { ...facts, reason: review.reason }, { level: "warn" })
  } else {
    await log.event("order.review.approved", facts)
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
