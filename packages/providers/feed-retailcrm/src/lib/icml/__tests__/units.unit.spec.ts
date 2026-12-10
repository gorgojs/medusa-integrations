import { formatDecimal, formatPrice, toCm, toKg, toNumber } from "../units"

describe("toKg", () => {
  it("converts grams with three decimals", () => {
    expect(toKg(1500, "g")).toBe(1.5)
    expect(toKg(1, "g")).toBe(0.001)
    expect(toKg(1234.5678, "g")).toBe(1.235)
  })

  it("keeps kilograms and rounds to three decimals", () => {
    expect(toKg(2.05, "kg")).toBe(2.05)
    expect(toKg(0.0004, "kg")).toBeUndefined()
    expect(toKg(0.0006, "kg")).toBe(0.001)
  })

  it("drops a weight that rounds to zero", () => {
    expect(toKg(0.4, "g")).toBeUndefined()
  })

  it.each([null, undefined, "", "abc", 0, -5, Number.NaN, Infinity])(
    "returns undefined for %p",
    (value) => {
      expect(toKg(value, "g")).toBeUndefined()
    }
  )

  it("accepts a numeric string", () => {
    expect(toKg("250", "g")).toBe(0.25)
  })
})

describe("toCm", () => {
  it("converts millimeters, centimeters and meters", () => {
    expect(toCm(508, "mm")).toBe(50.8)
    expect(toCm(50.8, "cm")).toBe(50.8)
    expect(toCm(1.5, "m")).toBe(150)
  })

  it("rounds to three decimals and drops what rounds to zero", () => {
    expect(toCm(0.01, "mm")).toBe(0.001)
    expect(toCm(0.004, "mm")).toBeUndefined()
  })

  it.each([null, undefined, "x", 0, -1])("returns undefined for %p", (value) => {
    expect(toCm(value, "cm")).toBeUndefined()
  })
})

describe("formatting", () => {
  it("writes a price with two decimals and a dot", () => {
    expect(formatPrice(14000)).toBe("14000.00")
    expect(formatPrice(10.5)).toBe("10.50")
    expect(formatPrice(0)).toBe("0.00")
  })

  it("writes a weight or a dimension without trailing zeros", () => {
    expect(formatDecimal(2.05)).toBe("2.05")
    expect(formatDecimal(100)).toBe("100")
    expect(formatDecimal(0.1 + 0.2)).toBe("0.3")
    expect(formatDecimal(999999999)).toBe("999999999")
  })

  it("reads numbers, not other values", () => {
    expect(toNumber("12.5")).toBe(12.5)
    expect(toNumber(null)).toBeUndefined()
    expect(toNumber("12a")).toBeUndefined()
  })
})
