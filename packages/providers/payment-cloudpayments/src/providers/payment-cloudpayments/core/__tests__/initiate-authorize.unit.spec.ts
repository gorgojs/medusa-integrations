import { PaymentSessionStatus } from "@medusajs/framework/utils"
import {
  API_SECRET,
  cart,
  CART_ID,
  CUSTOMER_ID,
  makeProvider,
  PUBLIC_ID,
  RECEIPT_OPTIONS,
  SESSION_ID,
  sessionData,
  transaction,
  TRANSACTION_ID,
} from "./test-utils"

describe("CloudPayments initiatePayment", () => {
  it("returns the widget parameters with the amount as a number and the session as externalId", async () => {
    const { provider, client } = makeProvider()
    const output = await provider.initiatePayment({
      amount: 1300,
      currency_code: "rub",
      data: { session_id: SESSION_ID },
      context: { idempotency_key: SESSION_ID },
    })
    expect(output.id).toBe(SESSION_ID)
    expect(output.status).toBe(PaymentSessionStatus.PENDING)
    expect(output.data.widget).toEqual({
      publicTerminalId: PUBLIC_ID,
      amount: 1300,
      currency: "RUB",
      paymentSchema: "Single",
      externalId: SESSION_ID,
      description: `Корзина ${CART_ID}`,
      culture: "ru-RU",
      receiptEmail: "buyer@example.com",
      userInfo: { accountId: CUSTOMER_ID, email: "buyer@example.com", phone: "+79991234567" },
      metadata: { cart_id: CART_ID },
    })
    expect(output.data).toMatchObject({
      session_id: SESSION_ID,
      instance_id: "cloudpayments-1",
      cart_id: CART_ID,
      account_id: CUSTOMER_ID,
      amount: 1300,
      currency_code: "rub",
      capture: true,
      transaction_id: null,
      status: null,
      receipt: null,
      refunds: [],
    })
    expect(JSON.stringify(output.data)).not.toContain(API_SECRET)
    expect(Object.values(client).some((fn) => fn.mock.calls.length)).toBe(false)
  })

  it("asks for a hold with capture off", async () => {
    const { provider } = makeProvider({ capture: false })
    const output = await provider.initiatePayment({ amount: 10, currency_code: "rub", data: { session_id: SESSION_ID } })
    expect(output.data.widget.paymentSchema).toBe("Dual")
    expect(output.data.capture).toBe(false)
  })

  it("passes no accountId for a guest", async () => {
    const { provider } = makeProvider({}, cart({ customer: { id: "cus_guest", has_account: false } }))
    const output = await provider.initiatePayment({ amount: 1300, currency_code: "rub", data: { session_id: SESSION_ID } })
    expect(output.data.widget.userInfo.accountId).toBeUndefined()
    expect(output.data.account_id).toBeNull()
  })

  it("passes EUR in upper case (К5) and the storefront's language", async () => {
    const { provider } = makeProvider()
    const output = await provider.initiatePayment({
      amount: 19.99,
      currency_code: "eur",
      data: { session_id: SESSION_ID, culture: "en-US" },
    })
    expect(output.data.widget).toMatchObject({ currency: "EUR", amount: 19.99, culture: "en-US", description: `Cart ${CART_ID}` })
  })

  it("overwrites keys the storefront forged", async () => {
    const { provider, logger } = makeProvider()
    const output = await provider.initiatePayment({
      amount: 1300,
      currency_code: "rub",
      data: { session_id: SESSION_ID, amount: 1, transaction_id: 999, widget: { amount: 1 }, publicId: "pk_evil" },
    })
    expect(output.data.amount).toBe(1300)
    expect(output.data.transaction_id).toBeNull()
    expect(output.data.widget.amount).toBe(1300)
    expect(output.data.publicId).toBeNull()
    expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining("ignores session data keys: amount, transaction_id, widget, publicId"))
  })

  it("builds the receipt at 22% from the tax lines when receipts are on", async () => {
    const { provider } = makeProvider(RECEIPT_OPTIONS)
    const output = await provider.initiatePayment({ amount: 1300, currency_code: "rub", data: { session_id: SESSION_ID } })
    expect(output.data.receipt.items).toEqual([
      expect.objectContaining({ label: "Футболка (M)", amount: 1000, vat: 22, method: 4, object: 1 }),
      expect.objectContaining({ label: "Курьер", amount: 300, vat: 22, method: 4, object: 4 }),
    ])
    expect(output.data.widget.receipt).toEqual(output.data.receipt)
    expect(provider.runReceipt).toHaveBeenCalledWith(expect.objectContaining({ purpose: "payment", amount: 1300 }))
  })

  it("builds a prepayment receipt at the calculated rate 122", async () => {
    const { provider } = makeProvider({ ...RECEIPT_OPTIONS, receiptMode: "prepayment" })
    const output = await provider.initiatePayment({ amount: 1300, currency_code: "rub", data: { session_id: SESSION_ID } })
    expect(output.data.receipt.items.map((item: any) => [item.vat, item.method])).toEqual([
      [122, 1],
      [122, 1],
    ])
  })

  it("fails without the cart when receipts are on, goes on without it otherwise", async () => {
    const { provider } = makeProvider(RECEIPT_OPTIONS, null)
    await expect(provider.initiatePayment({ amount: 1, currency_code: "rub", data: { session_id: SESSION_ID } })).rejects.toThrow(
      "receipts need the cart"
    )
    const second = makeProvider({}, null)
    second.provider.getCart.mockRejectedValue(new Error("query down"))
    const output = await second.provider.initiatePayment({ amount: 1, currency_code: "rub", data: { session_id: SESSION_ID } })
    expect(output.data.widget.description).toBe(`Корзина ${SESSION_ID}`)
    expect(second.logger.warn).toHaveBeenCalled()
  })

  it("needs a session id", async () => {
    const { provider } = makeProvider()
    await expect(provider.initiatePayment({ amount: 1, currency_code: "rub", data: {} })).rejects.toThrow("needs data.session_id")
  })

  it("rebuilds the parameters on updatePayment and leaves a paid session alone", async () => {
    const { provider } = makeProvider()
    const output = await provider.updatePayment({ amount: 1500, currency_code: "rub", data: sessionData({ culture: "en-US" }) })
    expect(output.data.widget).toMatchObject({ amount: 1500, culture: "en-US" })
    const paid = sessionData({ transaction_id: TRANSACTION_ID })
    expect((await provider.updatePayment({ amount: 1500, currency_code: "rub", data: paid })).data).toBe(paid)
    await expect(provider.updatePayment({ amount: 1, currency_code: "rub", data: {} })).rejects.toThrow("needs data.session_id")
  })
})

describe("CloudPayments authorizePayment", () => {
  it("waits while CloudPayments has no payment", async () => {
    const { provider, client } = makeProvider()
    client.findPayment.mockResolvedValue(null)
    const output = await provider.authorizePayment({ data: sessionData() })
    expect(output.status).toBe(PaymentSessionStatus.PENDING)
    expect(client.findPayment).toHaveBeenCalledWith(SESSION_ID)
  })

  it.each([
    ["AwaitingAuthentication", PaymentSessionStatus.PENDING],
    ["Authorized", PaymentSessionStatus.AUTHORIZED],
    ["Completed", PaymentSessionStatus.CAPTURED],
    ["Declined", PaymentSessionStatus.ERROR],
    ["Cancelled", PaymentSessionStatus.ERROR],
  ])("maps %s to %s and keeps the transaction", async (status, expected) => {
    const { provider, client } = makeProvider()
    client.findPayment.mockResolvedValue(transaction({ Status: status }))
    const output = await provider.authorizePayment({ data: sessionData() })
    expect(output.status).toBe(expected)
    expect(output.data).toMatchObject({ transaction_id: TRANSACTION_ID, status })
  })

  it("refuses a payment for another amount or currency", async () => {
    const { provider, client, logger } = makeProvider()
    client.findPayment.mockResolvedValue(transaction({ Amount: 1 }))
    expect((await provider.authorizePayment({ data: sessionData() })).status).toBe(PaymentSessionStatus.ERROR)
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("not authorizing it"))

    client.findPayment.mockResolvedValue(transaction({ Currency: "USD" }))
    expect((await provider.authorizePayment({ data: sessionData() })).status).toBe(PaymentSessionStatus.ERROR)
  })

  it("reads by transaction id once known", async () => {
    const { provider, client } = makeProvider()
    client.getPayment.mockResolvedValue(transaction())
    await provider.authorizePayment({ data: sessionData({ transaction_id: TRANSACTION_ID }) })
    expect(client.getPayment).toHaveBeenCalledWith(TRANSACTION_ID)
    expect(client.findPayment).not.toHaveBeenCalled()
  })

  it("passes an API failure on", async () => {
    const { provider, client, logger } = makeProvider()
    client.findPayment.mockRejectedValue(new Error("down"))
    await expect(provider.authorizePayment({ data: sessionData() })).rejects.toThrow("down")
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("authorizePayment failed"))
  })
})
