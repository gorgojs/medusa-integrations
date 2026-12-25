import { PaymentActions, PaymentSessionStatus } from "@medusajs/framework/utils"
import { cultureFor, descriptionFor } from "../culture"
import { readReceipt, readRefunds, readSessionInput, readTransactionId, toPaymentData } from "../payment-data"
import { sessionStatusFor, webhookActionFor } from "../status-map"

describe("status map", () => {
  it("maps every transaction status", () => {
    expect(sessionStatusFor("AwaitingAuthentication")).toBe(PaymentSessionStatus.PENDING)
    expect(sessionStatusFor("Authorized")).toBe(PaymentSessionStatus.AUTHORIZED)
    expect(sessionStatusFor("Completed")).toBe(PaymentSessionStatus.CAPTURED)
    expect(sessionStatusFor("Cancelled")).toBe(PaymentSessionStatus.CANCELED)
    expect(sessionStatusFor("Declined")).toBe(PaymentSessionStatus.ERROR)
  })

  it("keeps an unknown status pending with a warn", () => {
    const logger = { warn: jest.fn() } as any
    expect(sessionStatusFor("Refunded", logger)).toBe(PaymentSessionStatus.PENDING)
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("Refunded"))
    expect(sessionStatusFor(undefined, logger)).toBe(PaymentSessionStatus.PENDING)
    expect(logger.warn).toHaveBeenCalledTimes(1)
  })

  it("takes the webhook action from the status", () => {
    expect(webhookActionFor({ Status: "Completed", OperationType: "Payment" })).toBe(PaymentActions.SUCCESSFUL)
    expect(webhookActionFor({ Status: "Authorized", OperationType: "Payment" })).toBe(PaymentActions.AUTHORIZED)
    // a Confirm body from D: no OperationType at all
    expect(webhookActionFor({ Status: "Completed" })).toBe(PaymentActions.SUCCESSFUL)
    expect(webhookActionFor({ Status: "Completed", OperationType: "Refund" })).toBe(PaymentActions.NOT_SUPPORTED)
    expect(webhookActionFor({ Status: "Completed", OperationType: "CardPayout" })).toBe(PaymentActions.NOT_SUPPORTED)
    expect(webhookActionFor({ Status: "Declined" })).toBe(PaymentActions.NOT_SUPPORTED)
    expect(webhookActionFor({})).toBe(PaymentActions.NOT_SUPPORTED)
  })
})

describe("payment data", () => {
  it("keeps only the keys a storefront may send", () => {
    const input = readSessionInput({
      session_id: "payses_1",
      culture: "en-US",
      amount: 1,
      transaction_id: 99,
      widget: {},
      publicId: "pk_x",
    })
    expect(input).toEqual({
      sessionId: "payses_1",
      culture: "en-US",
      dropped: ["amount", "transaction_id", "widget", "publicId"],
    })
    expect(readSessionInput(undefined)).toEqual({ sessionId: undefined, culture: undefined, dropped: [] })
  })

  it("writes every provider key, null when unset", () => {
    expect(toPaymentData({ session_id: "payses_1" })).toEqual({
      session_id: "payses_1",
      instance_id: null,
      cart_id: null,
      account_id: null,
      amount: null,
      currency_code: null,
      capture: null,
      culture: null,
      widget: null,
      receipt: null,
      transaction_id: null,
      status: null,
      refunds: [],
    })
  })

  it("reads the transaction id, the refunds and the receipt", () => {
    expect(readTransactionId({ transaction_id: 1001 })).toBe(1001)
    expect(readTransactionId({ transaction_id: "1001" })).toBe(1001)
    expect(readTransactionId({ transaction_id: "abc" })).toBeUndefined()
    expect(readTransactionId({ transaction_id: -1 })).toBeUndefined()
    expect(readTransactionId(undefined)).toBeUndefined()
    expect(readRefunds({ refunds: [{ transaction_id: 1, amount: 1 }] })).toHaveLength(1)
    expect(readRefunds({})).toEqual([])
    expect(readReceipt({ receipt: { items: [{}], amounts: {} } })).toBeDefined()
    expect(readReceipt({ receipt: { items: [] } })).toBeUndefined()
  })
})

describe("culture", () => {
  it("takes the three widget languages and their bare codes", () => {
    expect(cultureFor("ru-RU")).toBe("ru-RU")
    expect(cultureFor("en-us")).toBe("en-US")
    expect(cultureFor("kk_KZ")).toBe("kk-KZ")
    expect(cultureFor("ru")).toBe("ru-RU")
    expect(cultureFor("en")).toBe("en-US")
    expect(cultureFor("de-DE")).toBeUndefined()
    expect(cultureFor("fr")).toBeUndefined()
    expect(cultureFor(42)).toBeUndefined()
    expect(cultureFor("")).toBeUndefined()
  })

  it("describes the payment in the widget's language", () => {
    expect(descriptionFor("ru-RU", "cart_1")).toBe("Корзина cart_1")
    expect(descriptionFor("kk-KZ", "cart_1")).toBe("Корзина cart_1")
    expect(descriptionFor("en-US", "cart_1")).toBe("Cart cart_1")
  })
})
