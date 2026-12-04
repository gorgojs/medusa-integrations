import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  cancelOrderWorkflow,
  completeOrderWorkflow,
  createOrderPaymentCollectionWorkflow,
  createOrderWorkflow,
  createProductsWorkflow,
  createRegionsWorkflow,
  markPaymentCollectionAsPaid,
  refundPaymentWorkflow,
} from "@medusajs/core-flows"

type Scenario = "paid" | "completed" | "refunded" | "canceled" | "placed"
const SCENARIOS: Scenario[] = ["completed", "refunded", "canceled", "paid", "placed"]

/**
 * Medusa's own events (`medusa`): real orders go through Medusa's workflows, and the bridge of
 * `events` writes what they emit. `medusa exec` loads the plugins' subscribers, the bridge
 * among them, so this only runs the workflows.
 *
 * Every order is placed; then, in turn, paid and completed, paid and partly refunded, canceled,
 * paid, or left as placed.
 */
export async function medusaEvents(container: MedusaContainer, count = 5) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  for (let i = 0; i < count; i++) {
    const scenario = SCENARIOS[i % SCENARIOS.length]
    const quantity = 1 + (i % 3)
    const unitPrice = 500 * (1 + (i % 4))
    const order = await placeOrder(container, { unitPrice, quantity, variant: i })

    if (scenario === "canceled") {
      await cancelOrderWorkflow(container).run({ input: { order_id: order.id } })
      continue
    }
    if (scenario === "placed") continue

    const total = unitPrice * quantity
    const { result: collections } = await createOrderPaymentCollectionWorkflow(container).run({
      input: { order_id: order.id, amount: total },
    })
    await markPaymentCollectionAsPaid(container).run({
      input: { order_id: order.id, payment_collection_id: collections[0].id },
    })

    if (scenario === "completed") {
      await completeOrderWorkflow(container).run({ input: { orderIds: [order.id] } })
    } else if (scenario === "refunded") {
      const { data: payments } = await query.graph({
        entity: "payment",
        fields: ["id"],
        filters: { payment_collection_id: collections[0].id },
      })
      await refundPaymentWorkflow(container).run({ input: { payment_id: payments[0].id, amount: Math.round(total / 3) } })
    }
  }

  // The local bus hands events to subscribers after the workflow ends, without waiting for them.
  await settle()
}

/** Gives the local bus time to hand the last events to subscribers, which it does without waiting. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 1000))

/**
 * A real order of one line, placed through Medusa's workflow in the store's ruble region (or its
 * first), and announced with `order.placed` as a cart completed in the storefront would be.
 */
export async function placeOrder(
  container: MedusaContainer,
  { unitPrice, quantity = 1, variant = 0 }: { unitPrice: number; quantity?: number; variant?: number }
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const eventBus = container.resolve(Modules.EVENT_BUS)

  await ensureStore(container)
  const { data: regions } = await query.graph({ entity: "region", fields: ["id", "currency_code"] })
  const region = regions.find((r: any) => r.currency_code === "rub") ?? regions[0]
  const { data: variants } = await query.graph({
    entity: "product_variant",
    fields: ["id", "title", "product.title"],
    pagination: { take: 3 },
  })
  const { data: channels } = await query.graph({ entity: "sales_channel", fields: ["id"], pagination: { take: 1 } })
  const picked = variants[variant % variants.length]

  const { result: order } = await createOrderWorkflow(container).run({
    input: {
      region_id: region.id,
      currency_code: region.currency_code,
      sales_channel_id: channels[0]?.id,
      email: `demo+${Date.now()}-${variant}@example.com`,
      items: [
        {
          variant_id: picked.id,
          title: `${picked.product?.title ?? "Product"} ${picked.title ?? ""}`.trim(),
          quantity,
          unit_price: unitPrice,
          is_tax_inclusive: true,
        },
      ],
    } as never,
  })
  // A cart completed in the storefront emits this; an order created directly does not.
  await eventBus.emit({ name: "order.placed", data: { id: order.id } })
  return order
}

/**
 * What an order needs and a new database lacks: a ruble region and a product to sell. Each is
 * created once, on the first run, and shows up in Admin like any other.
 */
async function ensureStore(container: MedusaContainer) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const { data: regions } = await query.graph({ entity: "region", fields: ["id", "currency_code"] })
  if (!regions.some((r: any) => r.currency_code === "rub")) {
    await createRegionsWorkflow(container).run({ input: { regions: [{ name: "Russia", currency_code: "rub" }] } })
  }

  const { data: variants } = await query.graph({ entity: "product_variant", fields: ["id"], pagination: { take: 1 } })
  if (!variants.length) {
    const { data: channels } = await query.graph({ entity: "sales_channel", fields: ["id"], pagination: { take: 1 } })
    await createProductsWorkflow(container).run({
      input: {
        products: [
          {
            title: "Demo T-shirt",
            status: "published",
            options: [{ title: "Size", values: ["M", "L", "XL"] }],
            variants: ["M", "L", "XL"].map((size) => ({
              title: size,
              options: { Size: size },
              // An order of the demo takes no stock: the store has no stock location to take it from.
              manage_inventory: false,
              prices: [{ currency_code: "rub", amount: 1990 }],
            })),
            ...(channels[0] ? { sales_channels: [{ id: channels[0].id }] } : {}),
          },
        ],
      },
    })
  }
}
