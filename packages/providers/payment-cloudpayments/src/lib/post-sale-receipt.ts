import type { Logger, MedusaContainer, OrderDetailDTO } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { getLastFulfillmentStatus } from "@medusajs/medusa/core-flows"
import { ProviderKeys } from "../types"
import type { CustomerReceipt } from "../types/cloudpayments"
import type { CloudPaymentsOptions } from "../types/options"
import { readReceipt, readRefunds } from "../utils/payment-data"
import { buildPostSaleReceipt } from "../utils/receipt"
import {
  buildCloudPaymentsReceiptWorkflow,
  BuildCloudPaymentsReceiptInput,
} from "../workflows/build-cloudpayments-receipt"
import { CloudPaymentsClient, createCloudPaymentsClient } from "./cloudpayments-client"
import { resolveCloudPaymentsInstance } from "./integration"

/** The payment `metadata` key that marks a sent settlement receipt, so a repeated event sends nothing. */
export const POST_SALE_RECEIPT_MARK = "cloudpayments_post_sale_receipt"

const PROVIDER_PREFIX = `pp_${ProviderKeys.CLOUDPAYMENTS}_`

const ORDER_FIELDS = [
  "id",
  "display_id",
  "items.id",
  "items.raw_quantity",
  "items.detail.raw_fulfilled_quantity",
  "fulfillments.id",
  "fulfillments.packed_at",
  "fulfillments.shipped_at",
  "fulfillments.delivered_at",
  "fulfillments.canceled_at",
  "payment_collections.payments.id",
  "payment_collections.payments.provider_id",
  "payment_collections.payments.amount",
  "payment_collections.payments.currency_code",
  "payment_collections.payments.captured_at",
  "payment_collections.payments.canceled_at",
  "payment_collections.payments.data",
  "payment_collections.payments.metadata",
  "payment_collections.payments.refunds.id",
]

type OrderPayment = {
  id: string
  provider_id: string
  amount: number
  currency_code: string
  captured_at: string | Date | null
  canceled_at: string | Date | null
  data: Record<string, unknown> | null
  metadata: Record<string, unknown> | null
  refunds?: Array<{ id: string }> | null
}

type PostSaleOrder = {
  id: string
  display_id?: number
  items?: unknown[]
  fulfillments?: unknown[]
  payment_collections?: Array<{ payments?: OrderPayment[] | null }> | null
}

export type PostSaleReceiptDeps = {
  getClient?: (options: CloudPaymentsOptions, logger: Logger) => CloudPaymentsClient
  runReceipt?: (container: MedusaContainer, input: BuildCloudPaymentsReceiptInput) => Promise<CustomerReceipt>
}

const defaultDeps: Required<PostSaleReceiptDeps> = {
  getClient: (options, logger) =>
    createCloudPaymentsClient({ publicId: options.publicId, apiSecret: options.apiSecret }, { logger }),
  runReceipt: async (container, input) => {
    const { result } = await buildCloudPaymentsReceiptWorkflow(container).run({ input })
    return result
  },
}

/** Whether the order reached the event the instance waits for: delivered, or shipped in `shipment` mode. */
function reachedEvent(status: string, on: CloudPaymentsOptions["postSaleReceiptOn"]): boolean {
  if ((on ?? "delivery") === "shipment") {
    return status === "shipped" || status === "delivered"
  }
  return status === "delivered"
}

async function orderOfFulfillment(container: MedusaContainer, fulfillmentId: string): Promise<PostSaleOrder | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: fulfillments } = await query.graph({
    entity: "fulfillment",
    fields: ["id", "order.id"],
    filters: { id: fulfillmentId },
  })
  const orderId = (fulfillments as Array<{ order?: { id?: string } | null }>)[0]?.order?.id
  if (!orderId) {
    return null
  }
  const { data: orders } = await query.graph({ entity: "order", fields: ORDER_FIELDS, filters: { id: orderId } })
  return ((orders as PostSaleOrder[])[0] ?? null) as PostSaleOrder | null
}

/**
 * Sends the full settlement receipt for every CloudPayments payment of the order a fulfillment
 * belongs to, once the order is shipped or delivered as the instance asks. Only in `prepayment`
 * mode: the payment receipt there was a 100% prepayment. Never throws, so a failure leaves the
 * shipment alone and is logged instead.
 */
export async function sendPostSaleReceipts(
  container: MedusaContainer,
  fulfillmentId: string,
  deps: PostSaleReceiptDeps = {}
): Promise<void> {
  const logger: Logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const { getClient, runReceipt } = { ...defaultDeps, ...deps }
  let order: PostSaleOrder | null
  try {
    order = await orderOfFulfillment(container, fulfillmentId)
  } catch (error) {
    logger.error(`CloudPayments settlement receipt: reading the order of fulfillment ${fulfillmentId} failed: ${(error as Error)?.message}`)
    return
  }
  if (!order) {
    logger.debug(`CloudPayments settlement receipt: fulfillment ${fulfillmentId} belongs to no order`)
    return
  }
  const payments = (order.payment_collections ?? [])
    .flatMap((collection) => collection?.payments ?? [])
    .filter((payment) => payment?.provider_id?.startsWith(PROVIDER_PREFIX) && payment.captured_at && !payment.canceled_at)
  if (!payments.length) {
    return
  }
  const status = getLastFulfillmentStatus(order as unknown as OrderDetailDTO)

  for (const payment of payments) {
    const ids = { order_id: order.id, payment_id: payment.id, session_id: (payment.data?.session_id as string) ?? undefined }
    try {
      const instance = await resolveCloudPaymentsInstance(container, payment.data?.instance_id as string | null | undefined)
      if (!instance) {
        logger.warn(`CloudPayments settlement receipt ${JSON.stringify(ids)}: the instance is disabled or not configured, skipped`)
        continue
      }
      const { options } = instance
      if (!options.useReceipt || options.receiptMode !== "prepayment") {
        continue
      }
      if (!reachedEvent(status, options.postSaleReceiptOn)) {
        logger.debug(`CloudPayments settlement receipt ${JSON.stringify(ids)} waits: the order is ${status}`)
        continue
      }
      if (payment.metadata?.[POST_SALE_RECEIPT_MARK]) {
        logger.debug(`CloudPayments settlement receipt ${JSON.stringify(ids)} was already sent`)
        continue
      }
      if (payment.refunds?.length || readRefunds(payment.data).length) {
        logger.warn(
          `CloudPayments settlement receipt ${JSON.stringify(ids)} skipped: the payment has refunds, send it from the CloudPayments dashboard`
        )
        continue
      }
      const paid = readReceipt(payment.data)
      if (!paid) {
        logger.warn(`CloudPayments settlement receipt ${JSON.stringify(ids)} skipped: the payment carried no receipt`)
        continue
      }
      if (!options.inn) {
        logger.warn(`CloudPayments settlement receipt ${JSON.stringify(ids)} skipped: the INN is not set`)
        continue
      }

      const receipt = await runReceipt(container, {
        purpose: "post_sale",
        cart: null,
        ids,
        receipt: buildPostSaleReceipt(paid),
        amount: payment.amount,
      })
      const accountId = payment.data?.account_id
      const { receiptId } = await getClient(options, logger).createReceipt(
        {
          Inn: options.inn,
          Type: "Income",
          CustomerReceipt: receipt,
          InvoiceId: ids.session_id,
          ...(typeof accountId === "string" && accountId ? { AccountId: accountId } : {}),
        },
        `post-sale-${payment.id}`
      )
      await container.resolve(Modules.PAYMENT).updatePayment({
        id: payment.id,
        metadata: { ...(payment.metadata ?? {}), [POST_SALE_RECEIPT_MARK]: { receipt_id: receiptId ?? null, sent_at: new Date().toISOString() } },
      } as { id: string })
      logger.info(`CloudPayments settlement receipt ${JSON.stringify({ ...ids, receipt_id: receiptId })} sent`)
    } catch (error) {
      logger.error(`CloudPayments settlement receipt ${JSON.stringify(ids)} failed: ${(error as Error)?.message}`)
    }
  }
}
