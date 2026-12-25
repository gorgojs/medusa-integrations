import { MedusaError, PaymentSessionStatus } from "@medusajs/framework/utils"
import { buildReceipt } from "../../../../utils/receipt"
import { CART_ID, makeProvider, RECEIPT_OPTIONS, SESSION_ID, sessionData, transaction, TRANSACTION_ID } from "./test-utils"

const receipt = buildReceipt(
  {
    items: [{ title: "Футболка (M)", quantity: 1, total: 1000, taxRate: 22 }],
    shipping: [{ title: "Курьер", quantity: 1, total: 300, taxRate: null }],
    email: "buyer@example.com",
  },
  { taxItemDefault: "none", taxShippingDefault: "22" },
  { amount: 1300 }
)

describe("CloudPayments capturePayment", () => {
  it("does not call confirm for a completed transaction", async () => {
    const { provider, client } = makeProvider()
    client.getPayment.mockResolvedValue(transaction({ Status: "Completed" }))
    const output = await provider.capturePayment({ data: sessionData({ transaction_id: TRANSACTION_ID }), context: { idempotency_key: "capt_1" } })
    expect(client.confirm).not.toHaveBeenCalled()
    expect(output.data).toMatchObject({ status: "Completed" })
  })

  it("confirms a hold in full with the capture id as X-Request-ID and the receipt in JsonData", async () => {
    const { provider, client, logger } = makeProvider(RECEIPT_OPTIONS)
    client.getPayment.mockResolvedValue(transaction({ Status: "Authorized" }))
    const output = await provider.capturePayment({
      data: sessionData({ transaction_id: TRANSACTION_ID, receipt }),
      context: { idempotency_key: "capt_1" },
    })
    expect(client.confirm).toHaveBeenCalledWith(
      { transactionId: TRANSACTION_ID, amount: 1300, jsonData: { cloudPayments: { customerReceipt: receipt } } },
      "capt_1"
    )
    expect(output.data).toMatchObject({ status: "Completed", transaction_id: TRANSACTION_ID })
    expect(logger.info).toHaveBeenCalled()
  })

  it("finds the transaction by the session when the data has none", async () => {
    const { provider, client } = makeProvider()
    client.findPayment.mockResolvedValue(transaction({ Status: "Authorized" }))
    await provider.capturePayment({ data: sessionData(), context: { idempotency_key: "capt_1" } })
    expect(client.findPayment).toHaveBeenCalledWith(SESSION_ID)
    expect(client.confirm).toHaveBeenCalledWith(expect.objectContaining({ jsonData: undefined }), "capt_1")
  })

  it("passes a confirm failure on, so Medusa records no capture (К2)", async () => {
    const { provider, client } = makeProvider()
    client.getPayment.mockResolvedValue(transaction({ Status: "Authorized" }))
    client.confirm.mockRejectedValue(new MedusaError(MedusaError.Types.INVALID_DATA, "declined"))
    await expect(
      provider.capturePayment({ data: sessionData({ transaction_id: TRANSACTION_ID }), context: { idempotency_key: "capt_1" } })
    ).rejects.toThrow("declined")
  })

  it("refuses a declined transaction and a missing one", async () => {
    const { provider, client } = makeProvider()
    client.getPayment.mockResolvedValue(transaction({ Status: "Declined" }))
    await expect(provider.capturePayment({ data: sessionData({ transaction_id: TRANSACTION_ID }) })).rejects.toMatchObject({
      type: MedusaError.Types.NOT_ALLOWED,
    })
    client.findPayment.mockResolvedValue(null)
    await expect(provider.capturePayment({ data: sessionData() })).rejects.toMatchObject({ type: MedusaError.Types.NOT_FOUND })
  })
})

describe("CloudPayments refundPayment", () => {
  it("refunds 30 of 100 as 30.00 with a one-line receipt and the refund key (К1, К6)", async () => {
    const { provider, client } = makeProvider(RECEIPT_OPTIONS)
    client.refund.mockResolvedValue({ TransactionId: 2001 })
    const output = await provider.refundPayment({
      amount: 30,
      data: sessionData({ transaction_id: TRANSACTION_ID, receipt }),
      context: { idempotency_key: "ref_1" },
    })
    const [input, key] = client.refund.mock.calls[0]
    expect(key).toBe("ref_1")
    expect(input.transactionId).toBe(TRANSACTION_ID)
    expect(input.amount).toBe(30)
    expect(input.jsonData.cloudPayments.customerReceipt.items).toEqual([
      expect.objectContaining({ label: `Возврат по корзине ${CART_ID}`, amount: 30, quantity: 1 }),
    ])
    expect(provider.runReceipt).toHaveBeenCalledWith(expect.objectContaining({ purpose: "refund", amount: 30 }))
    expect(output.data.refunds).toEqual([{ transaction_id: 2001, amount: 30, idempotency_key: "ref_1" }])
  })

  it("sends the payment's receipt for a full refund and keeps two refunds apart", async () => {
    const { provider, client } = makeProvider(RECEIPT_OPTIONS)
    client.refund.mockResolvedValueOnce({ TransactionId: 2001 }).mockResolvedValueOnce({ TransactionId: 2002 })
    const first = await provider.refundPayment({
      amount: 1300,
      data: sessionData({ transaction_id: TRANSACTION_ID, receipt }),
      context: { idempotency_key: "ref_1" },
    })
    expect(client.refund.mock.calls[0][0].jsonData.cloudPayments.customerReceipt.items).toEqual(receipt.items)
    const second = await provider.refundPayment({ amount: 10, data: first.data, context: { idempotency_key: "ref_2" } })
    expect(client.refund.mock.calls[1][1]).toBe("ref_2")
    expect(second.data.refunds.map((r: any) => r.transaction_id)).toEqual([2001, 2002])
  })

  it("does not refund the same key twice", async () => {
    const { provider, client } = makeProvider()
    const data = sessionData({ transaction_id: TRANSACTION_ID, refunds: [{ transaction_id: 2001, amount: 30, idempotency_key: "ref_1" }] })
    await provider.refundPayment({ amount: 30, data, context: { idempotency_key: "ref_1" } })
    expect(client.refund).not.toHaveBeenCalled()
  })

  it("sends no receipt when receipts are off", async () => {
    const { provider, client } = makeProvider()
    client.refund.mockResolvedValue({ TransactionId: 2001 })
    await provider.refundPayment({ amount: 30, data: sessionData({ transaction_id: TRANSACTION_ID, receipt }), context: { idempotency_key: "ref_1" } })
    expect(client.refund.mock.calls[0][0].jsonData).toBeUndefined()
  })

  it("passes a refund failure on, so Medusa records no refund (К2)", async () => {
    const { provider, client } = makeProvider()
    client.refund.mockRejectedValue(new MedusaError(MedusaError.Types.INVALID_DATA, "refund declined"))
    await expect(
      provider.refundPayment({ amount: 30, data: sessionData({ transaction_id: TRANSACTION_ID }), context: { idempotency_key: "ref_1" } })
    ).rejects.toThrow("refund declined")
  })

  it("finds the payment by the session when the data has no transaction", async () => {
    const { provider, client } = makeProvider()
    client.findPayment.mockResolvedValue(transaction())
    client.refund.mockResolvedValue({ TransactionId: 2001 })
    const output = await provider.refundPayment({ amount: 30, data: sessionData(), context: { idempotency_key: "ref_1" } })
    expect(output.data.transaction_id).toBe(TRANSACTION_ID)
    client.findPayment.mockResolvedValue(null)
    await expect(provider.refundPayment({ amount: 30, data: sessionData(), context: { idempotency_key: "ref_9" } })).rejects.toMatchObject({
      type: MedusaError.Types.NOT_FOUND,
    })
  })
})

describe("CloudPayments cancelPayment", () => {
  it("voids a hold with the payment id as the key", async () => {
    const { provider, client } = makeProvider()
    client.getPayment.mockResolvedValue(transaction({ Status: "Authorized" }))
    const output = await provider.cancelPayment({ data: sessionData({ transaction_id: TRANSACTION_ID }), context: { idempotency_key: "pay_1" } })
    expect(client.void).toHaveBeenCalledWith(TRANSACTION_ID, "pay_1")
    expect(output.data.status).toBe("Cancelled")
  })

  it("refuses a completed payment", async () => {
    const { provider, client } = makeProvider()
    client.getPayment.mockResolvedValue(transaction({ Status: "Completed" }))
    await expect(provider.cancelPayment({ data: sessionData({ transaction_id: TRANSACTION_ID }) })).rejects.toMatchObject({
      type: MedusaError.Types.NOT_ALLOWED,
    })
    expect(client.void).not.toHaveBeenCalled()
  })

  it("needs no call for a declined, a canceled or a missing payment", async () => {
    const { provider, client } = makeProvider()
    client.getPayment.mockResolvedValue(transaction({ Status: "Declined" }))
    await provider.cancelPayment({ data: sessionData({ transaction_id: TRANSACTION_ID }) })
    client.getPayment.mockResolvedValue(transaction({ Status: "Cancelled" }))
    await provider.cancelPayment({ data: sessionData({ transaction_id: TRANSACTION_ID }) })
    client.findPayment.mockResolvedValue(null)
    await provider.cancelPayment({ data: sessionData() })
    expect(client.void).not.toHaveBeenCalled()
  })

  it("passes a void failure on", async () => {
    const { provider, client } = makeProvider()
    client.getPayment.mockResolvedValue(transaction({ Status: "Authorized" }))
    client.void.mockRejectedValue(new Error("void failed"))
    await expect(provider.cancelPayment({ data: sessionData({ transaction_id: TRANSACTION_ID }), context: { idempotency_key: "pay_1" } })).rejects.toThrow(
      "void failed"
    )
  })
})

describe("CloudPayments other methods", () => {
  it("deletes without calling the API and never throws", async () => {
    const { provider, client } = makeProvider()
    const data = sessionData()
    expect(await provider.deletePayment({ data })).toEqual({ data })
    expect(await provider.deletePayment({ data: undefined })).toEqual({ data: {} })
    expect(Object.values(client).some((fn) => fn.mock.calls.length)).toBe(false)
  })

  it("reports the status from CloudPayments", async () => {
    const { provider, client } = makeProvider()
    client.findPayment.mockResolvedValue(null)
    expect((await provider.getPaymentStatus({ data: sessionData() })).status).toBe(PaymentSessionStatus.PENDING)
    client.getPayment.mockResolvedValue(transaction({ Status: "Authorized" }))
    const status = await provider.getPaymentStatus({ data: sessionData({ transaction_id: TRANSACTION_ID }) })
    expect(status).toMatchObject({ status: PaymentSessionStatus.AUTHORIZED, data: { status: "Authorized" } })
    client.getPayment.mockRejectedValue(new Error("down"))
    await expect(provider.getPaymentStatus({ data: sessionData({ transaction_id: TRANSACTION_ID }) })).rejects.toThrow("down")
  })

  it("retrieves the payment", async () => {
    const { provider, client } = makeProvider()
    client.findPayment.mockResolvedValue(null)
    expect((await provider.retrievePayment({ data: sessionData() })).data.transaction_id).toBeNull()
    client.getPayment.mockResolvedValue(transaction())
    expect((await provider.retrievePayment({ data: sessionData({ transaction_id: TRANSACTION_ID }) })).data.status).toBe("Completed")
    client.getPayment.mockRejectedValue(new Error("down"))
    await expect(provider.retrievePayment({ data: sessionData({ transaction_id: TRANSACTION_ID }) })).rejects.toThrow("down")
  })

  it("needs a session id to look a payment up", async () => {
    const { provider } = makeProvider()
    await expect(provider.retrievePayment({ data: {} })).rejects.toThrow("needs data.session_id")
  })
})
