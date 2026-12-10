jest.mock(
  "@gorgo/telemetry",
  () => ({ createTelemetryClient: () => ({ track: () => {} }) }),
  { virtual: true }
)

import { runRetailcrmFeedsWorkflow } from "../run-retailcrm-feeds"
import { isRetailcrmFeedDue } from "../steps/get-due-retailcrm-feeds"
import {
  type FakeCatalog,
  makeContainer,
  makeFeed,
  manyProducts,
  onlyFile,
  parseFeed,
} from "./fakes"

const MINUTE = 60 * 1000

const catalog: FakeCatalog = {
  categories: [
    { id: "pcat_shirts", name: "Shirts" },
    { id: "pcat_tees", name: "T-shirts", parent_category_id: "pcat_shirts" },
  ],
  products: [
    {
      id: "prod_tee",
      title: "Tee",
      handle: "tee",
      category_ids: ["pcat_tees"],
      options: [{ id: "opt_size", title: "Size" }],
      variants: [
        {
          id: "variant_tee_s",
          title: "S",
          sku: "TEE-S",
          prices: { rub: 1990, eur: 20 },
          stock: 7,
          options: [{ value: "S", option: { id: "opt_size", title: "Size" } }],
        },
        {
          id: "variant_tee_m",
          title: "M",
          sku: "TEE-M",
          prices: { eur: 20 },
          stock: -2,
          options: [{ value: "M", option: { id: "opt_size", title: "Size" } }],
        },
      ],
    },
    {
      id: "prod_gift",
      title: "Gift card",
      variants: [{ id: "variant_gift", manage_inventory: false, prices: { rub: 500 } }],
    },
    {
      id: "prod_draft",
      title: "Draft",
      status: "draft",
      variants: [{ id: "variant_draft", prices: { rub: 1 }, stock: 1 }],
    },
    {
      id: "prod_other_channel",
      title: "Elsewhere",
      sales_channels: ["sc_other"],
      variants: [{ id: "variant_other", prices: { rub: 1 } }],
    },
  ],
}

async function run(options: Parameters<typeof makeContainer>[0], ids = ["rcfeed_1"]) {
  const deps = makeContainer(options)
  const { result } = await runRetailcrmFeedsWorkflow(deps.container).run({ input: { ids } })
  return { ...deps, result }
}

describe("runRetailcrmFeedsWorkflow", () => {
  describe("the file", () => {
    it("uploads a public XML file named after the feed and records it on the feed", async () => {
      const { result, fileService, feedService } = await run({ feeds: [makeFeed()], catalog })

      const file = onlyFile(fileService)
      expect(file).toMatchObject({ filename: "main.xml", mimeType: "application/xml", access: "public" })
      expect(result).toEqual([
        expect.objectContaining({
          id: "rcfeed_1",
          status: "generated",
          file_key: file.key,
          previous_file_key: null,
          products: 3,
          offers: 4,
          skipped: 0,
        }),
      ])
      const feed = feedService.feeds.get("rcfeed_1")!
      expect(feed.file_key).toBe(file.key)
      expect(feed.last_export_at).toBeInstanceOf(Date)
      expect(feed.last_error).toBeNull()
    })

    it("writes the shop, all categories and the channel's products only", async () => {
      const { fileService } = await run({ feeds: [makeFeed()], catalog })
      const { shop } = parseFeed(onlyFile(fileService).content)

      expect(shop.name).toBe("Gorgo Store")
      expect(shop.company).toBe("Gorgo LLC")
      expect(shop.categories.category.map((c: any) => [c["@id"], c["@parentId"]])).toEqual([
        ["pcat_shirts", undefined],
        ["pcat_tees", "pcat_shirts"],
      ])
      expect(shop.offers.offer.map((o: any) => o["@id"])).toEqual([
        "variant_draft",
        "variant_gift",
        "variant_tee_s",
        "variant_tee_m",
      ])
    })

    it("writes prices in the feed currency, quantities and product activity", async () => {
      const { fileService } = await run({ feeds: [makeFeed()], catalog })
      const offers = Object.fromEntries(
        parseFeed(onlyFile(fileService).content).shop.offers.offer.map((o: any) => [o["@id"], o])
      )

      expect(offers.variant_tee_s.price).toBe("1990.00")
      expect(offers.variant_tee_s["@quantity"]).toBe("7")
      expect(offers.variant_tee_s.name).toBe("Tee S")
      expect(offers.variant_tee_s.xmlId).toBe("TEE-S")
      expect(offers.variant_tee_s.categoryId).toEqual(["pcat_tees"])
      expect(offers.variant_tee_s.param).toEqual([
        { "@name": "Article", "@code": "article", "#text": "TEE-S" },
        { "@name": "Size", "@code": "size", "#text": "S" },
      ])
      expect(offers.variant_tee_m).not.toHaveProperty("price")
      expect(offers.variant_tee_m["@quantity"]).toBe("0")
      expect(offers.variant_gift).not.toHaveProperty("@quantity")
      expect(offers.variant_draft.productActivity).toBe("N")
      expect(offers.variant_tee_s).not.toHaveProperty("productActivity")
    })

    it("falls back to the feed title for the shop name", async () => {
      const { fileService } = await run({
        feeds: [makeFeed({ title: "Feed title", settings: { sales_channel_id: "sc_main", currency_code: "rub" } })],
        catalog,
      })
      const { shop } = parseFeed(onlyFile(fileService).content)
      expect(shop.name).toBe("Feed title")
      expect(shop).not.toHaveProperty("company")
    })

    it("reads the catalog in pages and keeps a product's variants together", async () => {
      const products = manyProducts(101)
      products[99].variants = [
        { id: "variant_100_a", prices: { rub: 1 }, stock: 1 },
        { id: "variant_100_b", prices: { rub: 2 }, stock: 1 },
        { id: "variant_100_c", prices: { rub: 3 }, stock: 1 },
      ]
      const { fileService, query, result, logger } = await run({
        feeds: [makeFeed()],
        catalog: { products },
      })

      const offers = parseFeed(onlyFile(fileService).content).shop.offers.offer
      expect(offers).toHaveLength(103)
      expect(offers.slice(99, 103).map((o: any) => o["@id"])).toEqual([
        "variant_100_a",
        "variant_100_b",
        "variant_100_c",
        "variant_101",
      ])
      const linkPages = query.graph.mock.calls
        .map(([config]) => config)
        .filter((config) => config.entity === "product_sales_channel")
        .map((config) => config.pagination)
      expect(linkPages).toEqual([
        { skip: 0, take: 100, order: { product_id: "ASC" } },
        { skip: 100, take: 100, order: { product_id: "ASC" } },
      ])
      expect(result[0]).toMatchObject({ products: 101, offers: 103 })
      expect(logger.debug).toHaveBeenCalledWith(
        expect.stringMatching(/feed rcfeed_1 page 2: 1 products, 1 offers, \d+ ms/)
      )
    })

    it("stops after an exactly full last page", async () => {
      const { query, fileService } = await run({
        feeds: [makeFeed()],
        catalog: { products: manyProducts(100) },
      })
      const linkCalls = query.graph.mock.calls.filter(([c]) => c.entity === "product_sales_channel")
      expect(linkCalls).toHaveLength(2)
      expect(parseFeed(onlyFile(fileService).content).shop.offers.offer).toHaveLength(100)
    })

    it("writes an empty catalog for a channel without products", async () => {
      const { fileService, result } = await run({
        feeds: [makeFeed({ settings: { sales_channel_id: "sc_empty", currency_code: "rub" } })],
        catalog,
      })
      const { shop } = parseFeed(onlyFile(fileService).content)
      expect(shop.offers).toBe("")
      expect(result[0]).toMatchObject({ status: "generated", offers: 0 })
    })

    it("deletes the previous file after a successful run", async () => {
      const { fileService, feedService } = await run({
        feeds: [makeFeed({ file_key: "old-main.xml" })],
        catalog,
      })
      expect(fileService.deleteFiles).toHaveBeenCalledWith(["old-main.xml"])
      expect(feedService.feeds.get("rcfeed_1")!.file_key).not.toBe("old-main.xml")
    })
  })

  describe("which feeds run", () => {
    it("runs the given feeds whatever their schedule or state", async () => {
      const { result } = await run({
        feeds: [makeFeed({ is_active: false, last_export_at: new Date() })],
        catalog,
      })
      expect(result.map((r) => r.status)).toEqual(["generated"])
    })

    it("runs only the active feeds that are due when no ids are given", async () => {
      const now = Date.now()
      const { result } = await run(
        {
          feeds: [
            makeFeed({ id: "rcfeed_new", file_name: "new" }),
            makeFeed({ id: "rcfeed_due", file_name: "due", last_export_at: new Date(now - 45 * MINUTE) }),
            makeFeed({ id: "rcfeed_fresh", last_export_at: new Date(now - 5 * MINUTE) }),
            makeFeed({ id: "rcfeed_failed", last_error_at: new Date(now - 5 * MINUTE) }),
            makeFeed({ id: "rcfeed_off", is_active: false }),
          ],
          catalog,
        },
        []
      )
      expect(result.map((r) => r.id).sort()).toEqual(["rcfeed_due", "rcfeed_new"])
    })

    it("takes the later of the last export and the last error", () => {
      const now = new Date("2026-01-01T12:00:00Z")
      const feed = makeFeed({
        schedule: 60,
        last_export_at: new Date("2026-01-01T10:00:00Z"),
        last_error_at: new Date("2026-01-01T11:30:00Z"),
      })
      expect(isRetailcrmFeedDue(feed, now)).toBe(false)
      expect(isRetailcrmFeedDue(feed, new Date("2026-01-01T12:30:00Z"))).toBe(true)
    })
  })

  describe("failures", () => {
    it("skips a feed whose lock is held", async () => {
      const deps = makeContainer({ feeds: [makeFeed({ file_key: "old.xml" })], catalog })
      deps.locking.held.add("retailcrm-feed:rcfeed_1")

      const { result } = await runRetailcrmFeedsWorkflow(deps.container).run({ input: { ids: ["rcfeed_1"] } })

      expect(result).toEqual([{ id: "rcfeed_1", status: "busy" }])
      expect(deps.fileService.getUploadStream).not.toHaveBeenCalled()
      expect(deps.feedService.feeds.get("rcfeed_1")).toMatchObject({ file_key: "old.xml", last_error: null })
      expect(deps.logger.debug).toHaveBeenCalledWith(expect.stringContaining("being generated elsewhere"))
    })

    it("warns when the lock fails for another reason", async () => {
      const deps = makeContainer({ feeds: [makeFeed()], catalog })
      deps.locking.execute.mockRejectedValueOnce(new Error("redis is down"))

      const { result } = await runRetailcrmFeedsWorkflow(deps.container).run({ input: { ids: ["rcfeed_1"] } })

      expect(result).toEqual([{ id: "rcfeed_1", status: "busy" }])
      expect(deps.logger.warn).toHaveBeenCalledWith(expect.stringContaining("redis is down"))
    })

    it("records incomplete settings as the feed's error and writes no file", async () => {
      const { result, fileService, feedService, logger } = await run({
        feeds: [makeFeed({ file_key: "old.xml", settings: { currency_code: "rub" } })],
        catalog,
      })

      expect(result).toEqual([
        { id: "rcfeed_1", status: "failed", error: "Settings incomplete: choose a sales channel and a currency" },
      ])
      expect(fileService.getUploadStream).not.toHaveBeenCalled()
      const feed = feedService.feeds.get("rcfeed_1")!
      expect(feed.file_key).toBe("old.xml")
      expect(feed.last_error).toContain("Settings incomplete")
      expect(feed.last_error_at).toBeInstanceOf(Date)
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("rcfeed_1 failed"))
    })

    it("records settings that do not parse", async () => {
      const { result } = await run({
        feeds: [makeFeed({ settings: { sales_channel_id: "sc_main", currency_code: "RUB" } })],
        catalog,
      })
      expect(result[0]).toMatchObject({ status: "failed", error: expect.stringContaining("Settings invalid: currency_code") })
    })

    it("deletes the unfinished file and keeps the previous one when the upload fails", async () => {
      const { result, fileService, feedService } = await run({
        feeds: [makeFeed({ file_key: "old.xml" })],
        catalog,
        failUploadAfter: 2,
      })

      expect(result[0]).toMatchObject({ status: "failed", error: "upload failed" })
      expect(fileService.files.size).toBe(0)
      expect(fileService.partial.size).toBe(0)
      expect(fileService.deleteFiles).toHaveBeenCalledWith([expect.stringMatching(/-main\.xml$/)])
      expect(fileService.deleteFiles).not.toHaveBeenCalledWith(["old.xml"])
      expect(feedService.feeds.get("rcfeed_1")!.file_key).toBe("old.xml")
    })

    it("warns when the unfinished file cannot be deleted", async () => {
      const deps = makeContainer({ feeds: [makeFeed()], catalog, failUploadAfter: 1 })
      deps.fileService.deleteFiles.mockRejectedValueOnce(new Error("disk gone"))

      const { result } = await runRetailcrmFeedsWorkflow(deps.container).run({ input: { ids: ["rcfeed_1"] } })

      expect(result[0]).toMatchObject({ status: "failed" })
      expect(deps.logger.warn).toHaveBeenCalledWith(expect.stringContaining("could not delete the unfinished file"))
    })

    it("does not let one failing feed stop the others", async () => {
      const { result } = await run(
        {
          feeds: [
            makeFeed({ id: "rcfeed_bad", settings: null }),
            makeFeed({ id: "rcfeed_good", file_name: "good" }),
          ],
          catalog,
        },
        ["rcfeed_bad", "rcfeed_good"]
      )
      expect(result.map((r) => [r.id, r.status])).toEqual([
        ["rcfeed_bad", "failed"],
        ["rcfeed_good", "generated"],
      ])
    })

    it("deletes the new file of a feed deleted while it was generated", async () => {
      const deps = makeContainer({ feeds: [makeFeed()], catalog })
      const original = deps.fileService.getUploadStream.getMockImplementation()!
      deps.fileService.getUploadStream.mockImplementationOnce(async (input) => {
        deps.feedService.feeds.get("rcfeed_1")!.deleted_at = new Date()
        return original(input)
      })

      const { result } = await runRetailcrmFeedsWorkflow(deps.container).run({ input: { ids: ["rcfeed_1"] } })

      expect(result[0]).toMatchObject({ status: "generated" })
      expect(deps.fileService.files.size).toBe(0)
      expect(deps.feedService.updateRetailcrmFeeds).not.toHaveBeenCalled()
    })

    it("deletes the new files when saving the results fails", async () => {
      const deps = makeContainer({ feeds: [makeFeed({ file_key: "old.xml" })], catalog })
      deps.feedService.updateRetailcrmFeeds.mockRejectedValueOnce(new Error("db down"))

      await expect(
        runRetailcrmFeedsWorkflow(deps.container).run({ input: { ids: ["rcfeed_1"] } })
        // Medusa hands back a serialized step error, not an Error instance.
      ).rejects.toMatchObject({ message: "db down" })
      expect(deps.fileService.files.size).toBe(0)
      expect(deps.fileService.deleteFiles).not.toHaveBeenCalledWith(["old.xml"])
    })

    it("does not roll back a generated feed when the previous file cannot be deleted", async () => {
      const deps = makeContainer({ feeds: [makeFeed({ file_key: "old.xml" })], catalog })
      deps.fileService.deleteFiles.mockRejectedValueOnce(new Error("s3 says no"))

      const { result } = await runRetailcrmFeedsWorkflow(deps.container).run({ input: { ids: ["rcfeed_1"] } })

      expect(result[0]).toMatchObject({ status: "generated" })
      expect(deps.fileService.files.size).toBe(1)
      expect(deps.logger.warn).toHaveBeenCalledWith(expect.stringContaining("could not delete old.xml"))
    })
  })
})
