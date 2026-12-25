import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { FulfillmentWorkflowEvents } from "@medusajs/framework/utils"
import { sendPostSaleReceipts } from "../lib/post-sale-receipt"

/** A shipped or delivered fulfillment may complete the order: send its settlement receipt. */
export default async function cloudPaymentsPostSaleReceipt({ event, container }: SubscriberArgs<{ id: string }>) {
  await sendPostSaleReceipts(container, event.data.id)
}

export const config: SubscriberConfig = {
  event: [FulfillmentWorkflowEvents.SHIPMENT_CREATED, FulfillmentWorkflowEvents.DELIVERY_CREATED],
  context: { subscriberId: "cloudpayments-post-sale-receipt" },
}
