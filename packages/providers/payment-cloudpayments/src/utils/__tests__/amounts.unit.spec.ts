import { fromKopecks, sameAmount, toAmountNumber, toAmountString, toKopecks } from "../amounts"

describe("amounts", () => {
  it("formats with two decimals, rounding half up", () => {
    expect(toAmountString(100)).toBe("100.00")
    expect(toAmountString(10.005)).toBe("10.01")
    expect(toAmountString(0.1 + 0.2)).toBe("0.30")
    expect(toAmountString("1234.5")).toBe("1234.50")
    expect(toAmountNumber(99.999)).toBe(100)
  })

  it("rejects negative and non-finite amounts", () => {
    expect(() => toAmountString(-1)).toThrow("Invalid CloudPayments amount")
    expect(() => toAmountString(Number.NaN)).toThrow("Invalid CloudPayments amount")
  })

  it("compares a reported amount with the expected one", () => {
    expect(sameAmount("100.00", 100)).toBe(true)
    expect(sameAmount("100", 100)).toBe(true)
    expect(sameAmount(100, "100.00")).toBe(true)
    expect(sameAmount("99.99", 100)).toBe(false)
    expect(sameAmount("1e2", 100)).toBe(false)
    expect(sameAmount("", 100)).toBe(false)
    expect(sameAmount(undefined, 100)).toBe(false)
    expect(sameAmount("100.00", null)).toBe(false)
  })

  it("converts to kopecks and back", () => {
    expect(toKopecks(33.33)).toBe(3333)
    expect(toKopecks(0.1 + 0.2)).toBe(30)
    expect(fromKopecks(3334)).toBe(33.34)
  })
})
