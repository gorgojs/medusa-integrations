import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { INTEGRATION_MODULE } from "@gorgo/medusa-integration"
import { makeLogger, sessionData } from "../../providers/payment-cloudpayments/core/__tests__/test-utils"
import { CloudPaymentsApiError } from "../cloudpayments-client"
import { finalizeReceipt } from "../../workflows/build-cloudpayments-receipt"
import { POST_SALE_RECEIPT_MARK, sendPostSaleReceipts } from "../post-sale-receipt"

const FULFILLMENT_ID = "ful_01"
const ORDER_ID = "order_01"
const INN = "7707083893"

const PREPAYMENT_RECEIPT = {
  items: [
    { label: "Футболка (M)", price: 1000, quantity: 1, amount: 1000, vat: 122, method: 1, object: 1, unitCode: 0 },
    { label: "Курьер", price: 300, quantity: 1, amount: 300, vat: 122, method: 1, object: 4, unitCode: 0 },
  ],
  taxationSystem: 0,
  email: "buyer@example.com",
  amounts: { electronic: 1300 },
}

const raw = (n: number) => ({ value: String(n), precision: 20 })
const DATE = new Date("2026-12-24T10:00:00Z")

function fulfillment(state: "packed" | "shipped" | "delivered") {
  return {
    id: FULFILLMENT_ID,
    packed_at: DATE,
    shipped_at: state === "packed" ? null : DATE,
    delivered_at: state === "delivered" ? DATE : null,
    canceled_at: null,
  }
}

function payment(overrides: Record<string, unknown> = {}) {
  return {
    id: "pay_01",
    provider_id: "pp_cloudpayments_cloudpayments",
    amount: 1300,
    currency_code: "rub",
    captured_at: DATE,
    canceled_at: null,
    data: sessionData({ instance_id: "one", receipt: PREPAYMENT_RECEIPT, transaction_id: 1001, status: "Completed" }),
    metadata: null,
    refunds: [],
    ...overrides,
  }
}

function setup(
  options: {
    fulfillments?: unknown[]
    items?: unknown[]
    payments?: unknown[]
    settings?: Record<string, unknown> | null
    orderId?: string | null
  } = {}
) {
  const logger = makeLogger()
  const order = {
    id: ORDER_ID,
    items: options.items ?? [{ id: "item_1", raw_quantity: raw(1), detail: { raw_fulfilled_quantity: raw(1) } }],
    fulfillments: options.fulfillments ?? [fulfillment("delivered")],
    payment_collections: [{ payments: options.payments ?? [payment()] }],
  }
  const query = {
    graph: jest.fn(async ({ entity }: { entity: string }) => {
      if (entity === "fulfillment") {
        return { data: options.orderId === null ? [{ id: FULFILLMENT_ID, order: null }] : [{ id: FULFILLMENT_ID, order: { id: ORDER_ID } }] }
      }
      return { data: [order] }
    }),
  }
  const settings =
    options.settings === null
      ? null
      : {
          publicId: "pk",
          apiSecret: "secret",
          useReceipt: true,
          receiptMode: "prepayment",
          postSaleReceiptOn: "delivery",
          inn: INN,
          taxItemDefault: "none",
          taxShippingDefault: "22",
          ...options.settings,
        }
  const integration = { getResolvedOptions: jest.fn(async () => (settings ? { options: settings } : null)) }
  const paymentModule = { updatePayment: jest.fn() }
  const container = {
    resolve: jest.fn(
      (key: string) =>
        ({
          [ContainerRegistrationKeys.LOGGER]: logger,
          [ContainerRegistrationKeys.QUERY]: query,
          [INTEGRATION_MODULE]: integration,
          [Modules.PAYMENT]: paymentModule,
        })[key]
    ),
  } as any
  const client = { createReceipt: jest.fn().mockResolvedValue({ receiptId: "rcpt_1" }) }
  const runReceipt = jest.fn(async (_container: unknown, input: any) => finalizeReceipt(input, undefined))
  const deps = { getClient: jest.fn(() => client as any), runReceipt }
  return { container, logger, query, integration, paymentModule, client, runReceipt, deps }
}

describe("sendPostSaleReceipts", () => {
  it("sends the settlement receipt once the order is delivered and marks the payment", async () => {
    const { container, client, paymentModule, runReceipt, integration, deps, logger } = setup()
    await sendPostSaleReceipts(container, FULFILLMENT_ID, deps)

    expect(integration.getResolvedOptions).toHaveBeenCalledWith("cloudpayments", "one")
    expect(runReceipt).toHaveBeenCalledWith(container, expect.objectContaining({ purpose: "post_sale", amount: 1300 }))
    expect(client.createReceipt).toHaveBeenCalledTimes(1)
    const [body, key] = client.createReceipt.mock.calls[0]
    expect(key).toBe("post-sale-pay_01")
    expect(body).toMatchObject({ Inn: INN, Type: "Income", InvoiceId: sessionData().session_id, AccountId: sessionData().account_id })
    expect(body.CustomerReceipt.items.map((i: any) => [i.method, i.vat])).toEqual([
      [4, 22],
      [4, 22],
    ])
    expect(body.CustomerReceipt.amounts).toEqual({ electronic: 0, advancePayment: 1300 })
    expect(paymentModule.updatePayment).toHaveBeenCalledWith({
      id: "pay_01",
      metadata: { [POST_SALE_RECEIPT_MARK]: { receipt_id: "rcpt_1", sent_at: expect.any(String) } },
    })
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("rcpt_1"))
  })

  it("does not go to CloudPayments again for a marked payment", async () => {
    const marked = payment({ metadata: { [POST_SALE_RECEIPT_MARK]: { receipt_id: "rcpt_1", sent_at: "2026-12-24" } } })
    const { container, client, paymentModule, deps } = setup({ payments: [marked] })
    await sendPostSaleReceipts(container, FULFILLMENT_ID, deps)
    expect(client.createReceipt).not.toHaveBeenCalled()
    expect(paymentModule.updatePayment).not.toHaveBeenCalled()
  })

  it("waits for the rest of a partly delivered order", async () => {
    const { container, client, deps } = setup({
      fulfillments: [fulfillment("delivered"), { ...fulfillment("packed"), id: "ful_02" }],
    })
    await sendPostSaleReceipts(container, FULFILLMENT_ID, deps)
    expect(client.createReceipt).not.toHaveBeenCalled()
  })

  it("waits while items are still unfulfilled", async () => {
    const { container, client, deps } = setup({
      items: [{ id: "item_1", raw_quantity: raw(2), detail: { raw_fulfilled_quantity: raw(1) } }],
    })
    await sendPostSaleReceipts(container, FULFILLMENT_ID, deps)
    expect(client.createReceipt).not.toHaveBeenCalled()
  })

  it("sends nothing in single receipt mode", async () => {
    const { container, client, deps } = setup({ settings: { receiptMode: "single" } })
    await sendPostSaleReceipts(container, FULFILLMENT_ID, deps)
    expect(client.createReceipt).not.toHaveBeenCalled()
  })

  it("sends nothing with receipts turned off", async () => {
    const { container, client, deps } = setup({ settings: { useReceipt: false } })
    await sendPostSaleReceipts(container, FULFILLMENT_ID, deps)
    expect(client.createReceipt).not.toHaveBeenCalled()
  })

  it("skips a payment with a refund and warns", async () => {
    const { container, client, logger, deps } = setup({ payments: [payment({ refunds: [{ id: "ref_1" }] })] })
    await sendPostSaleReceipts(container, FULFILLMENT_ID, deps)
    expect(client.createReceipt).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("refunds"))
  })

  it("skips a payment whose data records a refund", async () => {
    const refunded = payment({
      data: sessionData({ instance_id: "one", receipt: PREPAYMENT_RECEIPT, refunds: [{ transaction_id: 1002, amount: 100 }] }),
    })
    const { container, client, deps } = setup({ payments: [refunded] })
    await sendPostSaleReceipts(container, FULFILLMENT_ID, deps)
    expect(client.createReceipt).not.toHaveBeenCalled()
  })

  it("sends on shipment only in shipment mode", async () => {
    const shipped = setup({ fulfillments: [fulfillment("shipped")], settings: { postSaleReceiptOn: "shipment" } })
    await sendPostSaleReceipts(shipped.container, FULFILLMENT_ID, shipped.deps)
    expect(shipped.client.createReceipt).toHaveBeenCalledTimes(1)

    const waiting = setup({ fulfillments: [fulfillment("shipped")] })
    await sendPostSaleReceipts(waiting.container, FULFILLMENT_ID, waiting.deps)
    expect(waiting.client.createReceipt).not.toHaveBeenCalled()
  })

  it("logs a refusal of the API as an error and does not throw", async () => {
    const { container, client, logger, paymentModule, deps } = setup()
    client.createReceipt.mockRejectedValue(
      new CloudPaymentsApiError("invalid_data", "CloudPayments createReceipt refused: Inn is invalid", {
        operation: "createReceipt",
        vendorMessage: "Inn is invalid",
      })
    )
    await expect(sendPostSaleReceipts(container, FULFILLMENT_ID, deps)).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining(ORDER_ID))
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("Inn is invalid"))
    expect(paymentModule.updatePayment).not.toHaveBeenCalled()
  })

  it("ignores payments of other providers and payments not captured or canceled", async () => {
    const { container, integration, deps } = setup({
      payments: [
        payment({ id: "pay_tk", provider_id: "pp_tkassa_tkassa" }),
        payment({ id: "pay_auth", captured_at: null }),
        payment({ id: "pay_void", canceled_at: DATE }),
      ],
    })
    await sendPostSaleReceipts(container, FULFILLMENT_ID, deps)
    expect(integration.getResolvedOptions).not.toHaveBeenCalled()
  })

  it("does nothing for a fulfillment without an order", async () => {
    const { container, query, deps } = setup({ orderId: null })
    await sendPostSaleReceipts(container, FULFILLMENT_ID, deps)
    expect(query.graph).toHaveBeenCalledTimes(1)
  })

  it("warns and skips when the instance is disabled", async () => {
    const { container, client, logger, deps } = setup({ settings: null })
    await sendPostSaleReceipts(container, FULFILLMENT_ID, deps)
    expect(client.createReceipt).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("disabled"))
  })

  it("warns and skips without a stored receipt or an INN", async () => {
    const noReceipt = setup({ payments: [payment({ data: sessionData({ instance_id: "one" }) })] })
    await sendPostSaleReceipts(noReceipt.container, FULFILLMENT_ID, noReceipt.deps)
    expect(noReceipt.client.createReceipt).not.toHaveBeenCalled()
    expect(noReceipt.logger.warn).toHaveBeenCalledWith(expect.stringContaining("no receipt"))

    const noInn = setup({ settings: { inn: undefined } })
    await sendPostSaleReceipts(noInn.container, FULFILLMENT_ID, noInn.deps)
    expect(noInn.client.createReceipt).not.toHaveBeenCalled()
    expect(noInn.logger.warn).toHaveBeenCalledWith(expect.stringContaining("INN"))
  })

  it("logs a failed order lookup and does not throw", async () => {
    const { container, query, logger, deps } = setup()
    query.graph.mockRejectedValue(new Error("database is down"))
    await expect(sendPostSaleReceipts(container, FULFILLMENT_ID, deps)).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("database is down"))
  })
})
