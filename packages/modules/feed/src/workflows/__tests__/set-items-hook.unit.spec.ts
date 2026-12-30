jest.mock("@gorgo/telemetry", () => ({
  createTelemetryClient: () => ({ track: () => {} }),
}))

import { StepResponse } from "@medusajs/framework/workflows-sdk"

import { buildFeedItemsWorkflow } from "../build-feed-items"
import { runFeedsWorkflow } from "../run-feeds"
import { makeContainer, makeFeed, manyProducts, onlyFile, parseFeed } from "./fakes"

// A workflow takes one handler per hook for the life of the process, so the
// handler is registered once and each test sets what it does.
let handler: ((input: any) => unknown) | null = null
const seen: any[] = []

buildFeedItemsWorkflow.hooks.setItems((input) => {
  seen.push(input)
  return (handler ? handler(input) : new StepResponse({ items: input.items })) as any
})

beforeEach(() => {
  handler = null
  seen.length = 0
})

const generate = async (productCount = 2) => {
  const deps = makeContainer({
    feeds: [makeFeed()],
    catalog: { products: manyProducts(productCount) },
  })
  const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })
  return { ...deps, result }
}

describe("setItems hook", () => {
  it("gets the format, the feed, its settings, the page's products and their items", async () => {
    await generate(2)
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({
      identifier: "test-feed",
      feed_id: "feed_1",
      settings: { sales_channel_id: "sc_main", currency_code: "rub" },
      products: [{ id: "prod_001" }, { id: "prod_002" }],
      items: [{ id: "variant_001" }, { id: "variant_002" }],
    })
  })

  it("runs once per page", async () => {
    await generate(150)
    expect(seen.map((input) => input.products.length)).toEqual([100, 50])
  })

  it("writes the items the handler returns", async () => {
    handler = (input) =>
      new StepResponse({
        items: input.items
          .filter((item: any) => item.id !== "variant_002")
          .map((item: any) => ({ ...item, vendor: "Gorgo" })),
      })

    const { fileService, result } = await generate(2)

    expect(parseFeed(onlyFile(fileService).content).items).toEqual([
      expect.objectContaining({ id: "variant_001", vendor: "Gorgo" }),
    ])
    expect(result[0]).toMatchObject({ status: "generated", items: 1 })
  })

  it.each([
    ["nothing", () => undefined, "setItems handler"],
    ["a plain object", () => ({ items: [] }), "setItems handler"],
    ["items that are not an array", () => new StepResponse({ items: "all" }), "setItems handler"],
    ["an item the format refuses", () => new StepResponse({ items: [{}] }), "items[0] has no id"],
  ])("fails the feed when the handler returns %s", async (_label, impl, message) => {
    handler = impl
    const { result, fileService, feedService } = await generate(1)

    expect(result[0]).toMatchObject({
      status: "failed",
      error: expect.stringContaining(message),
    })
    expect(fileService.files.size).toBe(0)
    expect(feedService.feeds.get("feed_1")!.last_error).toContain(message)
  })
})
