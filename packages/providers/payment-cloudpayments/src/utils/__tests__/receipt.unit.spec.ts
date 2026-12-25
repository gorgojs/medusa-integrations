import {
  buildPostSaleReceipt,
  buildReceipt,
  buildRefundReceipt,
  normalizePhone,
  receiptMatches,
  ReceiptOptions,
  ReceiptSource,
  sumTaxRates,
  toCalculatedVat,
  toJsonData,
  toOrdinaryVat,
  vatForRate,
} from "../receipt"

const logger = { warn: jest.fn(), debug: jest.fn(), info: jest.fn(), error: jest.fn() } as any

const options: ReceiptOptions = {
  taxItemDefault: "none",
  taxShippingDefault: "22",
}

function source(overrides: Partial<ReceiptSource> = {}): ReceiptSource {
  return {
    items: [{ title: "Футболка (M)", quantity: 1, total: 1000, taxRate: 22 }],
    shipping: [{ title: "Курьер", quantity: 1, total: 300, taxRate: null }],
    email: "buyer@example.com",
    phone: "+7 (999) 123-45-67",
    ...overrides,
  }
}

const sumOf = (items: { amount: number }[]) => Math.round(items.reduce((sum, item) => sum + item.amount * 100, 0))

describe("receipt", () => {
  beforeEach(() => jest.clearAllMocks())

  it("sums to the payment and puts the delivery in as a service", () => {
    const receipt = buildReceipt(source(), options, { amount: 1300, logger })
    expect(sumOf(receipt.items)).toBe(130000)
    expect(receipt.amounts).toEqual({ electronic: 1300 })
    expect(receipt.items).toEqual([
      { label: "Футболка (M)", price: 1000, quantity: 1, amount: 1000, vat: 22, method: 4, object: 1, unitCode: 0 },
      { label: "Курьер", price: 300, quantity: 1, amount: 300, vat: 22, method: 4, object: 4, unitCode: 0 },
    ])
    expect(receipt.email).toBe("buyer@example.com")
    expect(receipt.phone).toBe("+79991234567")
    expect(receipt.taxationSystem).toBeUndefined()
  })

  it("splits three pieces for 100.00 into 2 × 33.33 and 1 × 33.34", () => {
    const receipt = buildReceipt(
      source({ items: [{ title: "Носки", quantity: 3, total: 100, taxRate: 0 }], shipping: [] }),
      options,
      { amount: 100 }
    )
    expect(receipt.items.map(({ price, quantity, amount }) => ({ price, quantity, amount }))).toEqual([
      { price: 33.33, quantity: 2, amount: 66.66 },
      { price: 33.34, quantity: 1, amount: 33.34 },
    ])
    expect(sumOf(receipt.items)).toBe(10000)
  })

  it("maps 0, 5, 7, 10 and 22 to the same code and anything else to the default with a warn", () => {
    expect([0, 5, 7, 10, 22].map((rate) => vatForRate(rate, "none", logger))).toEqual([0, 5, 7, 10, 22])
    expect(logger.warn).not.toHaveBeenCalled()
    expect(vatForRate(20, "10", logger)).toBe(10)
    expect(vatForRate(18, "none", logger)).toBeNull()
    expect(logger.warn).toHaveBeenCalledTimes(2)
    expect(vatForRate(null, "22", logger)).toBe(22)
    expect(vatForRate(undefined, undefined, logger)).toBeNull()
  })

  it("takes taxItemDefault for an item without tax lines", () => {
    const receipt = buildReceipt(
      source({ items: [{ title: "A", quantity: 1, total: 10, taxRate: null }], shipping: [] }),
      { ...options, taxItemDefault: "10" },
      { amount: 10 }
    )
    expect(receipt.items[0].vat).toBe(10)
  })

  it("cuts a label longer than 124 characters", () => {
    const receipt = buildReceipt(
      source({ items: [{ title: "Я".repeat(200), quantity: 1, total: 10 }], shipping: [] }),
      options,
      { amount: 10 }
    )
    expect(receipt.items[0].label).toHaveLength(124)
    expect(receipt.items[0].label.endsWith("…")).toBe(true)
  })

  it("spreads a discount over the goods in proportion, the rest on the last", () => {
    const receipt = buildReceipt(
      source({
        items: [
          { title: "A", quantity: 1, total: 100 },
          { title: "B", quantity: 1, total: 200 },
        ],
        shipping: [{ title: "Доставка", quantity: 1, total: 50 }],
      }),
      options,
      { amount: 340 }
    )
    expect(receipt.items.map((item) => item.amount)).toEqual([96.67, 193.33, 50])
    expect(sumOf(receipt.items)).toBe(34000)
  })

  it("throws when a line comes to zero", () => {
    expect(() =>
      buildReceipt(source({ items: [{ title: "A", quantity: 1, total: 0 }], shipping: [] }), options, { amount: 0 })
    ).toThrow("comes to zero")
    expect(() => buildReceipt(source({ items: [], shipping: [] }), options, { amount: 10 })).toThrow("no lines")
  })

  it("takes the method and the object from the settings and the taxation only when set", () => {
    const receipt = buildReceipt(source(), { ...options, itemMethod: 3, itemObject: 13, taxation: "usn_income" }, { amount: 1300 })
    expect(receipt.items[0]).toMatchObject({ method: 3, object: 13 })
    expect(receipt.items[1]).toMatchObject({ method: 3, object: 4 })
    expect(receipt.taxationSystem).toBe(1)
  })

  it("makes a prepayment receipt with method 1 at calculated rates", () => {
    const receipt = buildReceipt(
      source({
        items: [
          { title: "A", quantity: 1, total: 100, taxRate: 22 },
          { title: "B", quantity: 1, total: 100, taxRate: 10 },
          { title: "C", quantity: 1, total: 100, taxRate: 5 },
          { title: "D", quantity: 1, total: 100, taxRate: 7 },
          { title: "E", quantity: 1, total: 100, taxRate: 0 },
          { title: "F", quantity: 1, total: 100, taxRate: null },
        ],
        shipping: [{ title: "Доставка", quantity: 1, total: 100 }],
      }),
      { ...options, itemMethod: 4, taxShippingDefault: "110", receiptMode: "prepayment" },
      { amount: 700 }
    )
    expect(receipt.items.map((item) => item.method)).toEqual([1, 1, 1, 1, 1, 1, 1])
    expect(receipt.items.map((item) => item.vat)).toEqual([122, 110, 105, 107, 0, null, 110])

    const settlement = buildPostSaleReceipt(receipt)
    expect(settlement.items.map((item) => item.method)).toEqual([4, 4, 4, 4, 4, 4, 4])
    expect(settlement.items.map((item) => item.vat)).toEqual([22, 10, 5, 7, 0, null, 10])
    expect(settlement.amounts).toEqual({ electronic: 0, advancePayment: 700 })
    expect(receiptMatches(settlement, 700)).toBe(true)
  })

  it("maps rates to calculated and back", () => {
    expect([5, 7, 10, 22, 0, null, 105].map((vat) => toCalculatedVat(vat as any))).toEqual([105, 107, 110, 122, 0, null, 105])
    expect([105, 107, 110, 122, 22, null].map((vat) => toOrdinaryVat(vat as any))).toEqual([5, 7, 10, 22, 22, null])
  })

  it("makes a partial refund receipt of one line for the amount refunded (К1)", () => {
    const payment = buildReceipt(source(), options, { amount: 1300 })
    const refund = buildRefundReceipt(payment, 30, "cart_1", options)
    expect(refund.items).toEqual([
      { label: "Возврат по корзине cart_1", price: 30, quantity: 1, amount: 30, vat: null, method: 4, object: 1, unitCode: 0 },
    ])
    expect(refund.amounts).toEqual({ electronic: 30 })
    expect(refund.email).toBe("buyer@example.com")
  })

  it("repeats the payment receipt for a full refund", () => {
    const payment = buildReceipt(source(), options, { amount: 1300 })
    expect(buildRefundReceipt(payment, 1300, "cart_1", options).items).toEqual(payment.items)
  })

  it("gives a partial refund of a prepayment the prepayment sign and a calculated rate", () => {
    const payment = buildReceipt(source(), { ...options, receiptMode: "prepayment" }, { amount: 1300 })
    const refund = buildRefundReceipt(payment, 30, "cart_1", { ...options, taxItemDefault: "22" })
    expect(refund.items[0]).toMatchObject({ method: 1, vat: 122 })
  })

  it("checks that a receipt adds up to the kopeck", () => {
    const receipt = buildReceipt(source(), options, { amount: 1300 })
    expect(receiptMatches(receipt, 1300)).toBe(true)
    expect(receiptMatches(receipt, 1300.01)).toBe(false)
    expect(receiptMatches({ ...receipt, amounts: { electronic: 1299 } }, 1300)).toBe(false)
    expect(receiptMatches({ ...receipt, items: [] }, 1300)).toBe(false)
  })

  it("puts the receipt where confirm and refund take it", () => {
    const receipt = buildReceipt(source(), options, { amount: 1300 })
    expect(toJsonData(receipt)).toEqual({ cloudPayments: { customerReceipt: receipt } })
  })

  it("normalizes phones and sums tax rates", () => {
    expect(normalizePhone("8 (999) 123-45-67")).toBe("+89991234567")
    expect(normalizePhone("123")).toBeUndefined()
    expect(normalizePhone(null)).toBeUndefined()
    expect(sumTaxRates([{ rate: 10 }, { rate: 12 }])).toBe(22)
    expect(sumTaxRates([])).toBeNull()
    expect(sumTaxRates(undefined)).toBeNull()
  })
})
