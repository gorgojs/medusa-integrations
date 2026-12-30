jest.mock("@gorgo/telemetry", () => ({
  createTelemetryClient: () => ({ track: () => {} }),
}))

import { isFeedDue } from "../../lib/due"
import { runFeedsWorkflow } from "../run-feeds"
import {
  CategoryFeedProvider,
  type FakeCatalog,
  makeContainer,
  makeFeed,
  makeRegistration,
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
      id: "prod_a",
      title: "Tee",
      category_ids: ["pcat_shirts", "pcat_tees"],
      variants: [
        { id: "variant_s", prices: { rub: 1990, eur: 20 }, stock: 7 },
        { id: "variant_m", prices: { eur: 20 }, stock: 2 },
      ],
    },
    {
      id: "prod_b",
      title: "Draft",
      status: "draft",
      category_ids: ["pcat_tees"],
      variants: [{ id: "variant_draft", prices: { rub: 1 }, stock: 1 }],
    },
    {
      id: "prod_c",
      title: "Elsewhere",
      sales_channels: ["sc_other"],
      variants: [{ id: "variant_other", prices: { rub: 1 } }],
    },
  ],
}

async function run(options: Parameters<typeof makeContainer>[0], ids = ["feed_1"]) {
  const deps = makeContainer(options)
  const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids } })
  return { ...deps, result }
}

describe("runFeedsWorkflow", () => {
  describe("the file", () => {
    it("uploads a public file of the format's type and records it on the feed", async () => {
      const { result, fileService, feedService } = await run({ feeds: [makeFeed()], catalog })

      const file = onlyFile(fileService)
      expect(file).toMatchObject({
        filename: "main.jsonl",
        mimeType: "application/x-ndjson",
        access: "public",
      })
      expect(result).toEqual([
        {
          id: "feed_1",
          status: "generated",
          file_key: file.key,
          previous_file_key: null,
          products: 2,
          items: 3,
          skipped: 0,
          ms: expect.any(Number),
        },
      ])
      const feed = feedService.feeds.get("feed_1")!
      expect(feed.file_key).toBe(file.key)
      expect(feed.last_export_at).toBeInstanceOf(Date)
      expect(feed.last_error).toBeNull()
    })

    it("gives the writer every category, and the items their prices and stock", async () => {
      const { fileService } = await run({ feeds: [makeFeed()], catalog })
      const { header, items, closed } = parseFeed(onlyFile(fileService).content)

      expect(header).toMatchObject({
        shop: "Gorgo Store",
        categories: [
          { id: "pcat_shirts", name: "Shirts", parent_category_id: null },
          { id: "pcat_tees", name: "T-shirts", parent_category_id: "pcat_shirts" },
        ],
      })
      expect(items).toEqual([
        { id: "variant_s", product_id: "prod_a", price: 1990, quantity: 7 },
        { id: "variant_m", product_id: "prod_a", quantity: 2 },
        { id: "variant_draft", product_id: "prod_b", price: 1, quantity: 1 },
      ])
      expect(closed).toBe(true)
    })

    it("reads neither prices nor stock for a format that does not ask for them", async () => {
      const { fileService, query } = await run({
        feeds: [makeFeed({ provider_id: "fd_category-feed_default" })],
        registrations: [makeRegistration({ klass: CategoryFeedProvider })],
        catalog,
      })

      expect(parseFeed(onlyFile(fileService).content).items.map((item) => item.id)).toEqual([
        "variant_s",
        "variant_m",
      ])
      const entities = query.graph.mock.calls.map(([config]) => config.entity)
      expect(entities).not.toContain("variant")
      expect(entities).not.toContain("product_variant_inventory_items")
    })

    it("counts what the writer skipped", async () => {
      const { result } = await run({
        feeds: [makeFeed()],
        catalog: {
          products: [
            {
              id: "prod_a",
              title: "A",
              variants: [
                { id: "variant_ok", prices: { rub: 1 } },
                { id: "variant_bad", prices: { rub: -1 } },
              ],
            },
          ],
        },
      })
      expect(result[0]).toMatchObject({ products: 1, items: 1, skipped: 1 })
    })

    it("reads the catalog in pages of 100, each product once", async () => {
      const { fileService, query, result, logger } = await run({
        feeds: [makeFeed()],
        catalog: { products: manyProducts(250) },
      })

      const ids = parseFeed(onlyFile(fileService).content).items.map((item) => item.id)
      expect(ids).toHaveLength(250)
      expect(new Set(ids).size).toBe(250)
      const cursors = query.graph.mock.calls
        .map(([config]) => config)
        .filter((config) => config.entity === "product_sales_channel")
        .map((config) => config.filters.product_id)
      expect(cursors).toEqual([
        undefined,
        { $gt: "prod_100" },
        { $gt: "prod_200" },
        { $gt: "prod_250" },
      ])
      expect(result[0]).toMatchObject({ products: 250, items: 250 })
      expect(logger.debug).toHaveBeenCalledWith(
        expect.stringMatching(/feed feed_1 page 3: 50 products, 50 items, \d+ ms/)
      )
    })

    it("loses no product when one leaves the channel between pages", async () => {
      const products = manyProducts(150)
      const deps = makeContainer({ feeds: [makeFeed()], catalog: { products } })
      const original = deps.query.graph.getMockImplementation()!
      deps.query.graph.mockImplementation(async (config) => {
        const answer = await original(config)
        if (config.entity === "product_sales_channel" && !config.filters.product_id) {
          products[0].sales_channels = ["sc_other"]
        }
        return answer
      })

      await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })

      const ids = parseFeed(onlyFile(deps.fileService).content).items.map((item) => item.id)
      expect(ids).toContain("variant_101")
      expect(ids).toHaveLength(150)
    })

    it("writes a complete file for a channel without products", async () => {
      const { fileService, result } = await run({
        feeds: [makeFeed({ settings: { sales_channel_id: "sc_empty" } })],
        catalog,
      })
      expect(parseFeed(onlyFile(fileService).content)).toMatchObject({ items: [], closed: true })
      expect(result[0]).toMatchObject({ status: "generated", items: 0 })
    })

    it("deletes the previous file after a successful run", async () => {
      const { fileService, feedService } = await run({
        feeds: [makeFeed({ file_key: "old-main.jsonl" })],
        catalog,
      })
      expect(fileService.deleteFiles).toHaveBeenCalledWith(["old-main.jsonl"])
      expect(feedService.feeds.get("feed_1")!.file_key).not.toBe("old-main.jsonl")
    })

    it("decodes the key of a file of feed-yandex 0.4.0 before deleting it", async () => {
      const { fileService } = await run({
        feeds: [makeFeed({ file_key: "1-%D1%84%D0%B8%D0%B4%201.xml.gz" })],
        catalog,
      })
      expect(fileService.deleteFiles).toHaveBeenCalledWith(["1-фид 1.xml.gz"])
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
            makeFeed({ id: "feed_new" }),
            makeFeed({ id: "feed_due", last_export_at: new Date(now - 45 * MINUTE) }),
            makeFeed({ id: "feed_fresh", last_export_at: new Date(now - 5 * MINUTE) }),
            makeFeed({ id: "feed_failed", last_error_at: new Date(now - 5 * MINUTE) }),
            makeFeed({ id: "feed_off", is_active: false }),
          ],
          catalog,
        },
        []
      )
      expect(result.map((r) => r.id).sort()).toEqual(["feed_due", "feed_new"])
    })

    it("takes the later of the last export and the last error", () => {
      const feed = makeFeed({
        schedule: 60,
        last_export_at: new Date("2026-01-01T10:00:00Z"),
        last_error_at: new Date("2026-01-01T11:30:00Z"),
      })
      expect(isFeedDue(feed, new Date("2026-01-01T12:00:00Z"))).toBe(false)
      expect(isFeedDue(feed, new Date("2026-01-01T12:30:00Z"))).toBe(true)
    })

    it("keeps to the schedule when the last run was saved seconds after its minute began", () => {
      const feed = makeFeed({ schedule: 10, last_export_at: new Date("2026-01-01T10:00:05Z") })
      expect(isFeedDue(feed, new Date("2026-01-01T10:09:00Z"))).toBe(false)
      expect(isFeedDue(feed, new Date("2026-01-01T10:10:00Z"))).toBe(true)
    })

    it("leaves out feeds no registration serves", async () => {
      const { result, fileService } = await run(
        {
          feeds: [
            makeFeed({ id: "feed_gone", provider_id: "fd_gone_default" }),
            makeFeed({ id: "feed_was_linked", integration_id: "int_test-feed_shop" }),
          ],
          catalog,
        },
        []
      )
      expect(result).toEqual([])
      expect(fileService.getUploadStream).not.toHaveBeenCalled()
    })

    it("fails a given feed no registration serves", async () => {
      const { result } = await run({
        feeds: [makeFeed({ provider_id: "fd_gone_default" })],
        catalog,
      })
      expect(result).toEqual([
        {
          id: "feed_1",
          status: "failed",
          error: expect.stringContaining('"fd_gone_default" is not registered'),
        },
      ])
    })
  })

  describe("failures", () => {
    it("skips a feed whose lock is held", async () => {
      const deps = makeContainer({ feeds: [makeFeed({ file_key: "old.jsonl" })], catalog })
      deps.locking.held.add("feed:feed_1")

      const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })

      expect(result).toEqual([{ id: "feed_1", status: "busy" }])
      expect(deps.fileService.getUploadStream).not.toHaveBeenCalled()
      expect(deps.feedService.feeds.get("feed_1")).toMatchObject({
        file_key: "old.jsonl",
        last_error: null,
      })
    })

    it("warns when the lock fails for another reason", async () => {
      const deps = makeContainer({ feeds: [makeFeed()], catalog })
      deps.locking.execute.mockRejectedValueOnce(new Error("redis is down"))

      const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })

      expect(result).toEqual([{ id: "feed_1", status: "busy" }])
      expect(deps.logger.warn).toHaveBeenCalledWith(expect.stringContaining("redis is down"))
    })

    it.each([
      [{ settings: { currency_code: "rub" } }, "Settings incomplete: sales_channel_id"],
      [{ settings: { sales_channel_id: "sc_main", currency_code: "RUB" } }, "Settings invalid: currency_code"],
      [{ file_name: null }, "File name is not set"],
    ])("records %j as the feed's error and writes no file", async (overrides, message) => {
      const { result, fileService, feedService } = await run({
        feeds: [makeFeed({ file_key: "old.jsonl", ...overrides } as any)],
        catalog,
      })

      expect(result[0]).toMatchObject({
        status: "failed",
        error: expect.stringContaining(message),
      })
      expect(fileService.getUploadStream).not.toHaveBeenCalled()
      const feed = feedService.feeds.get("feed_1")!
      expect(feed.file_key).toBe("old.jsonl")
      expect(feed.last_error).toContain(message)
      expect(feed.last_error_at).toBeInstanceOf(Date)
    })

    it("deletes the unfinished file and keeps the previous one when the upload fails", async () => {
      const { result, fileService, feedService } = await run({
        feeds: [makeFeed({ file_key: "old.jsonl" })],
        catalog,
        failUploadAfter: 2,
      })

      expect(result[0]).toMatchObject({ status: "failed", error: "upload failed" })
      expect(fileService.files.size).toBe(0)
      expect(fileService.partial.size).toBe(0)
      expect(fileService.deleteFiles).toHaveBeenCalledWith([expect.stringMatching(/-main\.jsonl$/)])
      expect(fileService.deleteFiles).not.toHaveBeenCalledWith(["old.jsonl"])
      expect(feedService.feeds.get("feed_1")!.file_key).toBe("old.jsonl")
    })

    it("deletes the unfinished file when the second page cannot be read", async () => {
      const deps = makeContainer({ feeds: [makeFeed()], catalog: { products: manyProducts(150) } })
      const original = deps.query.graph.getMockImplementation()!
      deps.query.graph.mockImplementation(async (config) => {
        if (config.entity === "product_sales_channel" && config.filters.product_id) {
          throw new Error("db down")
        }
        return original(config)
      })

      const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })

      expect(result[0]).toMatchObject({ status: "failed", error: "db down" })
      expect(deps.fileService.files.size).toBe(0)
      expect(deps.fileService.partial.size).toBe(0)
    })

    it("does not let one failing feed stop the others", async () => {
      const { result } = await run(
        {
          feeds: [makeFeed({ id: "feed_bad", settings: null }), makeFeed({ id: "feed_good" })],
          catalog,
        },
        ["feed_bad", "feed_good"]
      )
      expect(result.map((r) => [r.id, r.status])).toEqual([
        ["feed_bad", "failed"],
        ["feed_good", "generated"],
      ])
    })

    it("deletes the new file of a feed deleted while it was generated", async () => {
      const deps = makeContainer({ feeds: [makeFeed()], catalog })
      const original = deps.fileService.getUploadStream.getMockImplementation()!
      deps.fileService.getUploadStream.mockImplementationOnce(async (input) => {
        deps.feedService.feeds.get("feed_1")!.deleted_at = new Date()
        return original(input)
      })

      const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })

      expect(result[0]).toMatchObject({ status: "generated" })
      expect(deps.fileService.files.size).toBe(0)
      expect(deps.feedService.updateFeeds).not.toHaveBeenCalled()
      expect(deps.feedService.createFeeds).not.toHaveBeenCalled()
    })

    it("deletes the new file when it cannot be saved on the feed, and goes on", async () => {
      const deps = makeContainer({
        feeds: [makeFeed({ file_key: "old.jsonl" }), makeFeed({ id: "feed_2" })],
        catalog,
      })
      deps.feedService.updateFeeds.mockRejectedValueOnce(new Error("db down"))

      const { result } = await runFeedsWorkflow(deps.container).run({
        input: { ids: ["feed_1", "feed_2"] },
      })

      expect(result).toMatchObject([
        { id: "feed_1", status: "failed", error: "db down" },
        { id: "feed_2", status: "generated" },
      ])
      expect([...deps.fileService.files.keys()]).toEqual([
        deps.feedService.feeds.get("feed_2")!.file_key,
      ])
      expect(deps.feedService.feeds.get("feed_1")).toMatchObject({
        file_key: "old.jsonl",
        last_error: "db down",
      })
      expect(deps.fileService.deleteFiles).not.toHaveBeenCalledWith(["old.jsonl"])
    })

    it("does not roll back a generated feed when the previous file cannot be deleted", async () => {
      const deps = makeContainer({ feeds: [makeFeed({ file_key: "old.jsonl" })], catalog })
      deps.fileService.deleteFiles.mockRejectedValueOnce(new Error("s3 says no"))

      const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })

      expect(result[0]).toMatchObject({ status: "generated" })
      expect(deps.fileService.files.size).toBe(1)
      expect(deps.logger.warn).toHaveBeenCalledWith(
        expect.stringContaining("Could not delete old.jsonl")
      )
    })
  })

  describe("overlapping runs", () => {
    const settings = (shop_name: string) => ({
      shop_name,
      sales_channel_id: "sc_main",
      currency_code: "rub",
    })
    /** Runs `before` once, after a run has asked for the lock and before it gets it. */
    const beforeLock = (deps: ReturnType<typeof makeContainer>, before: () => unknown) => {
      const execute = deps.locking.execute.getMockImplementation()!
      deps.locking.execute.mockImplementationOnce(async (keys, job) => {
        await before()
        return execute(keys, job)
      })
    }

    it("keeps the file of a launch made while the run was busy with another feed", async () => {
      const deps = makeContainer({
        feeds: [
          makeFeed({ id: "feed_a", settings: settings("Old") }),
          makeFeed({ id: "feed_b" }),
        ],
        catalog,
      })
      const upload = deps.fileService.getUploadStream.getMockImplementation()!
      deps.fileService.getUploadStream
        .mockImplementationOnce(upload)
        .mockImplementationOnce(async (input) => {
          await deps.feedService.updateFeeds([{ id: "feed_a", settings: settings("New") }])
          await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_a"] } })
          return upload(input)
        })

      await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })

      const [a, b] = ["feed_a", "feed_b"].map((id) => deps.feedService.feeds.get(id)!.file_key!)
      expect(parseFeed(deps.fileService.files.get(a)!.content).header.shop).toBe("New")
      expect([...deps.fileService.files.keys()].sort()).toEqual([a, b].sort())
    })

    it("generates from the feed as it is once the lock is taken", async () => {
      const deps = makeContainer({
        feeds: [makeFeed({ file_key: "first.jsonl", settings: settings("Old") })],
        catalog,
      })
      beforeLock(deps, () =>
        deps.feedService.updateFeeds([
          { id: "feed_1", file_key: "second.jsonl", settings: settings("New") },
        ])
      )

      const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })

      expect(result[0]).toMatchObject({ previous_file_key: "second.jsonl" })
      expect(parseFeed(onlyFile(deps.fileService).content).header.shop).toBe("New")
      expect(deps.fileService.deleteFiles).toHaveBeenCalledWith(["second.jsonl"])
      expect(deps.fileService.deleteFiles).not.toHaveBeenCalledWith(["first.jsonl"])
    })

    it.each([
      ["another run has just generated", { last_export_at: new Date() }],
      ["was turned off meanwhile", { is_active: false }],
      ["was deleted meanwhile", { deleted_at: new Date() }],
    ])("skips a scheduled feed that %s", async (_name, changes) => {
      const deps = makeContainer({ feeds: [makeFeed()], catalog })
      beforeLock(deps, () => Object.assign(deps.feedService.feeds.get("feed_1")!, changes))

      const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })

      expect(result).toEqual([])
      expect(deps.fileService.getUploadStream).not.toHaveBeenCalled()
    })

    it("keeps a generated file when the lock was lost before it was released", async () => {
      const deps = makeContainer({ feeds: [makeFeed()], catalog })
      deps.locking.execute.mockImplementationOnce(async (_keys, job) => {
        await job()
        throw new Error("lock expired")
      })

      const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })

      expect(result[0]).toMatchObject({ status: "generated" })
      expect(deps.feedService.feeds.get("feed_1")).toMatchObject({
        file_key: onlyFile(deps.fileService).key,
        last_error: null,
      })
      expect(deps.logger.warn).toHaveBeenCalledWith(expect.stringContaining("lock expired"))
    })
  })
})
