jest.mock(
  "@gorgo/telemetry",
  () => ({ createTelemetryClient: () => ({ track: () => {} }) }),
  { virtual: true }
)

import { StepResponse } from "@medusajs/framework/workflows-sdk"

import { buildRetailcrmFeedOffersWorkflow } from "../build-retailcrm-feed-offers"
import { runRetailcrmFeedsWorkflow } from "../run-retailcrm-feeds"
import { makeContainer, makeFeed, manyProducts, onlyFile, parseFeed } from "./fakes"

// A workflow takes one handler per hook for the life of the process, so the
// handler is registered once and each test sets what it does.
let handler: ((input: any) => unknown) | null = null
const seen: any[] = []

buildRetailcrmFeedOffersWorkflow.hooks.setOffers((input) => {
  seen.push(input)
  if (!handler) {
    return new StepResponse({ offers: input.offers })
  }
  return handler(input) as any
})

beforeEach(() => {
  handler = null
  seen.length = 0
})

const generate = async (productCount = 2) => {
  const deps = makeContainer({ feeds: [makeFeed()], catalog: { products: manyProducts(productCount) } })
  const { result } = await runRetailcrmFeedsWorkflow(deps.container).run({ input: { ids: ["rcfeed_1"] } })
  return { ...deps, result }
}

describe("setOffers hook", () => {
  it("gets the feed, its settings, the page's products and their offers", async () => {
    await generate(2)
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({
      feed_id: "rcfeed_1",
      settings: expect.objectContaining({ sales_channel_id: "sc_main", currency_code: "rub" }),
      products: [expect.objectContaining({ id: "prod_001" }), expect.objectContaining({ id: "prod_002" })],
      offers: [expect.objectContaining({ id: "variant_001" }), expect.objectContaining({ id: "variant_002" })],
    })
  })

  it("runs once per page", async () => {
    await generate(150)
    expect(seen.map((input) => input.products.length)).toEqual([100, 50])
  })

  it("writes the offers the handler returns", async () => {
    handler = (input) =>
      new StepResponse({
        offers: input.offers
          .filter((offer: any) => offer.id !== "variant_002")
          .map((offer: any) => ({ ...offer, vendor: "Gorgo", purchasePrice: 50 })),
      })

    const { fileService, result } = await generate(2)
    const offers = parseFeed(onlyFile(fileService).content).shop.offers.offer

    expect(offers).toHaveLength(1)
    expect(offers[0]).toMatchObject({ "@id": "variant_001", vendor: "Gorgo", purchasePrice: "50.00" })
    expect(result[0]).toMatchObject({ status: "generated", offers: 1 })
  })

  it("passes the handler's offers through the ICML limits", async () => {
    handler = (input) =>
      new StepResponse({
        offers: input.offers.map((offer: any) => ({ ...offer, name: "n".repeat(300), barcode: "not a barcode" })),
      })

    const { fileService, logger } = await generate(1)
    const [offer] = parseFeed(onlyFile(fileService).content).shop.offers.offer

    expect(offer.name).toHaveLength(255)
    expect(offer).not.toHaveProperty("barcode")
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("offer variant_001: name is longer than 255"))
  })

  it.each([
    ["nothing", () => undefined],
    ["a plain object", () => ({ offers: [] })],
    ["offers that are not an array", () => new StepResponse({ offers: "all" })],
    ["an offer without an id", () => new StepResponse({ offers: [{ productId: "prod_1" }] })],
  ])("fails the feed when the handler returns %s", async (_label, impl) => {
    handler = impl
    const { result, fileService, feedService } = await generate(1)

    expect(result[0]).toMatchObject({
      status: "failed",
      error: expect.stringContaining("setOffers handler"),
    })
    expect(fileService.files.size).toBe(0)
    expect(feedService.feeds.get("rcfeed_1")!.last_error).toContain("setOffers handler")
  })
})
