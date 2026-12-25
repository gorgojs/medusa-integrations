import { createMedusaContainer } from "@medusajs/framework/utils"
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import { CustomerReceipt, WidgetParams } from "../../types/cloudpayments"
import { buildReceipt } from "../../utils/receipt"
import { applyPaymentParams, buildCloudPaymentsPaymentParamsWorkflow, paymentParamsResultGuard } from "../build-cloudpayments-payment-params"
import { buildCloudPaymentsReceiptWorkflow, finalizeReceipt, receiptResultGuard } from "../build-cloudpayments-receipt"
import { accountIdOf, toReceiptSource } from "../get-cloudpayments-cart"

const params: WidgetParams = {
  publicTerminalId: "pk_test",
  amount: 1300,
  currency: "RUB",
  paymentSchema: "Single",
  externalId: "payses_1",
  description: "Корзина cart_1",
  culture: "ru-RU",
  userInfo: { accountId: "cus_1", email: "buyer@example.com" },
  metadata: { cart_id: "cart_1" },
}

const receipt: CustomerReceipt = buildReceipt(
  { items: [{ title: "A", quantity: 1, total: 1000, taxRate: 22 }], shipping: [{ title: "B", quantity: 1, total: 300 }] },
  { taxItemDefault: "none", taxShippingDefault: "22" },
  { amount: 1300 }
)

// Medusa takes one handler per hook, registered once for the process: the tests switch its result.
let paramsResult: unknown = undefined
let receiptResult: ((input: any) => unknown) | undefined = undefined

buildCloudPaymentsPaymentParamsWorkflow.hooks.setPaymentParams(async () => new StepResponse(paramsResult as any))
buildCloudPaymentsReceiptWorkflow.hooks.setReceipt(async (input) => new StepResponse((receiptResult?.(input) ?? { receipt: input.receipt }) as any))

const container = createMedusaContainer()

describe("setPaymentParams hook", () => {
  it("changes the description and the methods", async () => {
    paramsResult = { description: "Заказ в магазине", restrictedPaymentMethods: ["Sbp"], metadata: { source: "web", cart_id: "evil" } }
    const { result } = await buildCloudPaymentsPaymentParamsWorkflow(container).run({ input: { cart: null, params } })
    expect(result).toMatchObject({
      description: "Заказ в магазине",
      restrictedPaymentMethods: ["Sbp"],
      metadata: { source: "web", cart_id: "cart_1" },
      amount: 1300,
      externalId: "payses_1",
    })
  })

  it("refuses a change of the amount or the session", async () => {
    paramsResult = { amount: 1 }
    await expect(buildCloudPaymentsPaymentParamsWorkflow(container).run({ input: { cart: null, params } })).rejects.toMatchObject({
      message: expect.stringContaining('may not change "amount"'),
    })
    paramsResult = { externalId: "payses_2" }
    await expect(buildCloudPaymentsPaymentParamsWorkflow(container).run({ input: { cart: null, params } })).rejects.toMatchObject({
      message: expect.stringContaining('may not change "externalId"'),
    })
  })

  it("validates every key it lets through", () => {
    const parse = (value: unknown) => () => paymentParamsResultGuard.parse(value)
    expect(parse(undefined)).toThrow("must return")
    expect(parse({ description: " " })).toThrow("description")
    expect(parse({ receiptEmail: 1 })).toThrow("receiptEmail")
    expect(parse({ restrictedPaymentMethods: ["Cash"] })).toThrow("restrictedPaymentMethods")
    expect(parse({ userInfo: [] })).toThrow("userInfo")
    expect(parse({ userInfo: { accountId: "x" } })).toThrow("userInfo.accountId")
    expect(parse({ userInfo: { phone: 7 } })).toThrow("userInfo.phone")
    expect(parse({ metadata: "x" })).toThrow("metadata")
    expect(parse({ userInfo: { phone: "+79990000000" }, receiptEmail: "a@b.c" })).not.toThrow()
  })

  it("merges the contacts and keeps the account", () => {
    expect(applyPaymentParams(params, { userInfo: { phone: "+79990000000" }, receiptEmail: "a@b.c" })).toMatchObject({
      userInfo: { accountId: "cus_1", email: "buyer@example.com", phone: "+79990000000" },
      receiptEmail: "a@b.c",
    })
    expect(applyPaymentParams(params, undefined)).toBe(params)
  })
})

describe("setReceipt hook", () => {
  it("changes a line's VAT", async () => {
    receiptResult = (input) => ({
      receipt: { ...input.receipt, items: input.receipt.items.map((item: any) => ({ ...item, vat: 10 })) },
    })
    const { result } = await buildCloudPaymentsReceiptWorkflow(container).run({
      input: { purpose: "payment", cart: null, ids: { session_id: "payses_1" }, receipt, amount: 1300 },
    })
    expect(result.items.map((item) => item.vat)).toEqual([10, 10])
  })

  it("refuses a receipt that is not exact to the kopeck", async () => {
    receiptResult = (input) => ({
      receipt: { ...input.receipt, items: input.receipt.items.map((item: any, i: number) => (i ? item : { ...item, amount: item.amount + 0.01 })), amounts: { electronic: 1300.01 } },
    })
    await expect(
      buildCloudPaymentsReceiptWorkflow(container).run({
        input: { purpose: "payment", cart: null, ids: {}, receipt, amount: 1300 },
      })
    ).rejects.toMatchObject({ message: expect.stringContaining("does not add up to 1300.00") })
    receiptResult = undefined
  })

  it("checks the shape and the amounts of a handler's receipt", () => {
    expect(() => receiptResultGuard.parse({})).toThrow("receipt.items")
    expect(() => receiptResultGuard.parse({ receipt: { items: [{ amount: 1 }] } })).toThrow("without amounts")
    expect(() => receiptResultGuard.parse({ receipt: { items: [{ amount: 1 }], amounts: { electronic: 2 } } })).toThrow("do not add up")
    expect(receiptResultGuard.parse({ receipt })).toEqual({ receipt })
    expect(finalizeReceipt({ purpose: "refund", cart: null, ids: {}, receipt, amount: 1300 }, undefined)).toBe(receipt)
  })
})

describe("cart helpers", () => {
  it("names items, picks the phone and the account", () => {
    const source = toReceiptSource({
      id: "cart_1",
      email: "a@b.c",
      items: [
        { product_title: "Футболка", variant_title: "M", quantity: 2, total: 200, tax_lines: [{ rate: 22 }] },
        { product_title: "Кружка", variant_title: "Кружка", quantity: 1, total: 100, tax_lines: null },
        { title: "Подарок", quantity: 1, total: 50 },
      ],
      shipping_methods: [{ name: null, total: 300, tax_lines: [{ rate: 10 }] }],
      shipping_address: null,
      billing_address: { phone: "+79990000000" },
    })
    expect(source.items.map((item) => [item.title, item.taxRate])).toEqual([
      ["Футболка (M)", 22],
      ["Кружка", null],
      ["Подарок", null],
    ])
    expect(source.shipping[0]).toMatchObject({ title: "Доставка", taxRate: 10 })
    expect(source.phone).toBe("+79990000000")
    expect(accountIdOf({ id: "c", customer: { id: "cus_1", has_account: true } })).toBe("cus_1")
    expect(accountIdOf({ id: "c", customer: { id: "cus_1", has_account: false } })).toBeNull()
    expect(accountIdOf(null)).toBeNull()
  })
})
