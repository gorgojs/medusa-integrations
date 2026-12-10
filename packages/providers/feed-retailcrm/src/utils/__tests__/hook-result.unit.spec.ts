import { offersResultGuard } from "../hook-result"

describe("offersResultGuard", () => {
  it("returns a result with an array of offers", () => {
    const value = { offers: [{ id: "v1", productId: "p1", name: "X" }] }
    expect(offersResultGuard.parse(value)).toBe(value)
    expect(offersResultGuard.parse({ offers: [] })).toEqual({ offers: [] })
  })

  it.each([undefined, null, "offers", { offers: "x" }, { other: [] }])(
    "rejects %p",
    (value) => {
      expect(() => offersResultGuard.parse(value)).toThrow(
        "setOffers handler must return new StepResponse({ offers })"
      )
    }
  )

  it.each([
    [null],
    ["v1"],
    [{ id: "", productId: "p1" }],
    [{ id: "v1" }],
    [{ id: 1, productId: "p1" }],
  ])("rejects an offer %p and names its index", (offer) => {
    expect(() =>
      offersResultGuard.parse({ offers: [{ id: "v0", productId: "p0" }, offer] })
    ).toThrow("returned offers[1] without a string id and productId")
  })
})
