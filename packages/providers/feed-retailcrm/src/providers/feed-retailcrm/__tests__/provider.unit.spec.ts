jest.mock("@gorgo/telemetry", () => ({
  createTelemetryClient: () => ({ track: () => {} }),
}))

import { readFileSync } from "fs"
import path from "path"

import { parseFeedSettings } from "@gorgo/medusa-feed"

import { memoryStream, mockLogger } from "../../../lib/icml/__tests__/helpers"
import feedProvider from ".."
import { RetailcrmFeedProvider } from "../service"
import catalog from "./__fixtures__/catalog.json"

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "__fixtures__", name), "utf-8")

const required = { sales_channel_id: "sc_main", currency_code: "rub" }

const setup = (settings: Record<string, unknown> = {}, title: string | null = "Main feed") => {
  const logger = mockLogger()
  const provider = new RetailcrmFeedProvider({ logger })
  const ctx = {
    feed: { id: "feed_1", title, file_name: "main" },
    settings: parseFeedSettings(provider.descriptor.options, { ...required, ...settings }) as any,
    logger,
  }
  return { provider, ctx }
}

/** The steps of the feed module: categories, one page of products, the end. */
const write = async ({ provider, ctx }: ReturnType<typeof setup>) => {
  const out = memoryStream()
  const writer = provider.createWriter(out.stream, ctx)
  await writer.start({
    categories: catalog.categories,
    date: new Date("2026-12-30T09:05:07.000Z"),
  })
  const items = provider.buildItems(
    {
      products: catalog.products,
      prices: new Map(Object.entries(catalog.prices)),
      availability: new Map(Object.entries(catalog.availability)),
    },
    ctx
  )
  const counts = await writer.writeItems(items)
  await writer.end()
  return { counts, content: out.text() }
}

describe("RetailcrmFeedProvider", () => {
  it("is registered in the feed module under its own identifier", () => {
    expect(feedProvider.services).toEqual([RetailcrmFeedProvider])
    expect(RetailcrmFeedProvider.identifier).toBe("retailcrm-feed")
  })

  // The files were written by the generator the package had before it became a provider.
  it.each([
    [
      "full.xml",
      {
        shop_name: "Gorgo & Co",
        company: "Gorgo LLC",
        product_url_template: "https://shop.example.com/products/{handle}?ref=crm",
      },
    ],
    ["minimal.xml", { weight_unit: "kg", dimension_unit: "mm" }],
  ])("writes %s byte for byte as before", async (name, settings) => {
    const { content, counts } = await write(setup(settings))
    expect(content).toBe(fixture(name))
    expect(counts).toEqual({ written: 4, skipped: 0 })
  })

  it("counts written and skipped offers per page", async () => {
    const { provider, ctx } = setup()
    const writer = provider.createWriter(memoryStream().stream, ctx)
    const offer = { id: "v1", productId: "p1", name: "A", productName: "A", categoryIds: [], pictures: [], params: [] }
    await writer.start({ categories: [], date: new Date() })
    expect(await writer.writeItems([offer])).toEqual({ written: 1, skipped: 0 })
    expect(await writer.writeItems([offer, { ...offer, id: "v2" }])).toEqual({ written: 1, skipped: 1 })
  })

  it("names the shop after the feed, or after its file when the feed has no title", async () => {
    expect((await write(setup({}, "Main feed"))).content).toContain("<name>Main feed</name>")
    expect((await write(setup({}, null))).content).toContain("<name>main</name>")
  })

  it("reads the products, the prices and the stock of the sales channel", () => {
    const { provider, ctx } = setup()
    expect(provider.getSelection(ctx.settings)).toEqual({
      sales_channel_id: "sc_main",
      currency_code: "rub",
      with_availability: true,
    })
  })

  describe("settings", () => {
    const { options, sections } = setup().provider.descriptor

    it("defaults to grams and centimeters", () => {
      expect(parseFeedSettings(options, required)).toEqual({
        ...required,
        weight_unit: "g",
        dimension_unit: "cm",
      })
    })

    it("needs a sales channel and a currency", () => {
      expect(() => parseFeedSettings(options, {})).toThrow(
        "Settings incomplete: sales_channel_id, currency_code"
      )
    })

    it.each(["https://shop.example.com/{handle}", "http://shop.example.com/p/{handle}?ref=feed"])(
      "accepts the product link template %s",
      (product_url_template) => {
        expect(parseFeedSettings(options, { ...required, product_url_template })).toMatchObject({
          product_url_template,
        })
      }
    )

    it.each([
      { product_url_template: "ftp://shop.example.com/{handle}" },
      { product_url_template: "https://shop.example.com/products" },
      { weight_unit: "lb" },
      { dimension_unit: "in" },
      { shop_name: "a".repeat(256) },
      { company: "a".repeat(256) },
      { currency_code: "RUB" },
    ])("rejects %j", (settings) => {
      expect(() => parseFeedSettings(options, { ...required, ...settings })).toThrow(
        `Settings invalid: ${Object.keys(settings)[0]}`
      )
    })

    it("shows every setting in one section", () => {
      expect(sections.flatMap((section) => [...section.options]).sort()).toEqual(
        Object.keys(options).sort()
      )
    })
  })

  describe("validateItems", () => {
    const { provider } = setup()

    it("passes offers through", () => {
      const offers = [{ id: "v1", productId: "p1" }]
      expect(provider.validateItems(offers)).toBe(offers)
    })

    it.each([
      [null],
      ["v1"],
      [{ id: "", productId: "p1" }],
      [{ id: "v1" }],
      [{ id: 1, productId: "p1" }],
    ])("rejects an offer %p and names its index", (offer) => {
      expect(() => provider.validateItems([{ id: "v0", productId: "p0" }, offer])).toThrow(
        "offers[1] has no string id and productId"
      )
    })
  })
})
