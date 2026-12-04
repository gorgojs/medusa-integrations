import type { ExecArgs } from "@medusajs/framework/types"
import { getEventLogger } from "@gorgo/medusa-event-log"
import { loyaltyEvents, orderEvents, translations } from "../event-log/catalog"
import { reviewOrder } from "../event-log/order-review"
import { recalculateLoyalty } from "../jobs/recalculate-loyalty"

/**
 * Fills the event log with enough events to try its filters, search and pagination.
 *
 *   yarn seed [orders]
 *
 * Writes the store's review of `orders` placed orders (300 by default) with made-up ids, some
 * approved and some sent to a manual review, a nightly loyalty run on the real customers, a run that
 * ends `partial` and one that ends `failed`. The script runs in its own
 * process, so the Medusa server sees these events only through a shared storage: set
 * `VICTORIALOGS_URL` in .env.
 */
export default async function seedEventLog({ container, args }: ExecArgs) {
  const count = Number(args?.[0] ?? 300)
  const orders = getEventLogger(container, { app: "orders", label: "Orders", events: orderEvents, translations })
  const loyalty = getEventLogger(container, { app: "loyalty", label: "Loyalty", events: loyaltyEvents, translations })

  // Prices by currency, so some orders pass the review rules and some do not.
  const prices: Record<string, number> = { EUR: 79, USD: 89, RUB: 7900 }
  const currencies = Object.keys(prices)
  for (let i = 1; i <= count; i++) {
    const currency = currencies[i % currencies.length]
    const items = 1 + (i % 6)
    const facts = {
      order_id: `order_seed_${String(i).padStart(4, "0")}`,
      display_id: String(1000 + i),
      total: items * prices[currency] * (1 + (i % 3)),
      currency,
      items,
    }
    const review = reviewOrder(facts)
    if (review.required) await orders.event("order.review.required", { ...facts, reason: review.reason }, { level: "warn" })
    else await orders.event("order.review.approved", facts)
  }

  await recalculateLoyalty(container)

  await loyalty.group("loyalty.recalculate", async (run) => {
    await run.warn("12 customers have no email, skipped", { attributes: { skipped: 12 } })
    await run.event("loyalty.customers.recalculated", { customers: 108, skipped: 12 })
  })

  await loyalty
    .group("loyalty.recalculate", async () => {
      throw new Error("The points service answered 503")
    })
    .catch(() => undefined)

  // The writer queues events and sends them in batches; wait for the last batch before exiting.
  await container.resolve<{ flush(): Promise<void> }>("gorgoEventLog").flush()
  console.log(`Wrote ${count} order reviews and 3 loyalty runs. Open Settings → Event log in Admin.`)
}
