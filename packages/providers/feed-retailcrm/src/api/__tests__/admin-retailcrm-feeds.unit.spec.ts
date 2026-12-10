jest.mock(
  "@gorgo/telemetry",
  () => ({ createTelemetryClient: () => ({ track: () => {} }) }),
  { virtual: true }
)

import * as feedsRoute from "../admin/retailcrm-feeds/route"
import * as feedRoute from "../admin/retailcrm-feeds/[id]/route"
import * as launchRoute from "../admin/retailcrm-feeds/[id]/launch/route"
import * as deleteFileRoute from "../admin/retailcrm-feeds/[id]/delete-file/route"
import { retailcrmFeedLockKey } from "../../workflows/steps/generate-retailcrm-feeds"
import { makeFeed, onlyFile } from "../../workflows/__tests__/fakes"
import { makeApiContainer, makeRequest, makeResponse } from "./helpers"

describe("GET /admin/retailcrm-feeds", () => {
  it("lists the feeds with the paging the query reports", async () => {
    const { container, feedGraph } = makeApiContainer({
      feeds: [makeFeed({ id: "rcfeed_1" }), makeFeed({ id: "rcfeed_2" })],
    })
    const queryConfig = { fields: ["id", "title"], pagination: { take: 20, skip: 0 } }
    const res = makeResponse()

    await feedsRoute.GET(makeRequest(container, { queryConfig, filterableFields: {} }), res as any)

    expect(feedGraph).toHaveBeenCalledWith({
      entity: "retailcrm_feed",
      fields: ["id", "title"],
      filters: {},
      pagination: { take: 20, skip: 0, order: { created_at: "DESC" } },
    })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({
      retailcrm_feeds: [
        { id: "rcfeed_1", title: "Main feed" },
        { id: "rcfeed_2", title: "Main feed" },
      ],
      count: 2,
      limit: 20,
      offset: 0,
    })
  })

  it("keeps the order the request asks for", async () => {
    const { container, feedGraph } = makeApiContainer()
    const order = { title: "ASC" }

    await feedsRoute.GET(
      makeRequest(container, { queryConfig: { fields: ["id"], pagination: { take: 5, skip: 5, order } } }),
      makeResponse() as any
    )

    expect(feedGraph).toHaveBeenCalledWith(
      expect.objectContaining({ pagination: { take: 5, skip: 5, order } })
    )
  })

  it("lists nothing for a store without feeds", async () => {
    const { container } = makeApiContainer()
    const res = makeResponse()

    await feedsRoute.GET(makeRequest(container, { queryConfig: { fields: ["id"] } }), res as any)

    expect(res.json).toHaveBeenCalledWith({
      retailcrm_feeds: [],
      count: 0,
      limit: 0,
      offset: 0,
    })
  })
})

describe("POST /admin/retailcrm-feeds", () => {
  it("creates the feed from the body and returns it", async () => {
    const { container, feedService } = makeApiContainer()
    const res = makeResponse()
    const body = { title: "RetailCRM", file_name: "retailcrm", is_active: true, schedule: 60 }

    await feedsRoute.POST(makeRequest(container, { validatedBody: body }), res as any)

    expect(feedService.createRetailcrmFeeds).toHaveBeenCalledWith([body])
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({
      retailcrm_feed: expect.objectContaining({ title: "RetailCRM", file_name: "retailcrm", is_active: true, schedule: 60 }),
    })
  })

  it("returns only the fields the query config asks for", async () => {
    const { container } = makeApiContainer()
    const res = makeResponse()

    await feedsRoute.POST(
      makeRequest(container, {
        validatedBody: { title: "RetailCRM", file_name: "retailcrm" },
        queryConfig: { fields: ["id", "title"] },
      }),
      res as any
    )

    expect(res.json).toHaveBeenCalledWith({
      retailcrm_feed: { id: expect.stringMatching(/^rcfeed_/), title: "RetailCRM" },
    })
  })
})

describe("GET /admin/retailcrm-feeds/:id", () => {
  it("returns the feed with the requested fields", async () => {
    const { container, feedGraph } = makeApiContainer({
      feeds: [makeFeed({ id: "rcfeed_1", title: "Main" })],
    })
    const res = makeResponse()

    await feedRoute.GET(
      makeRequest(container, { params: { id: "rcfeed_1" }, queryConfig: { fields: ["id", "title", "settings"] } }),
      res as any
    )

    expect(feedGraph).toHaveBeenCalledWith(
      { entity: "retailcrm_feed", filters: { id: "rcfeed_1" }, fields: ["id", "title", "settings"] },
      { throwIfKeyNotFound: true }
    )
    expect(res.json).toHaveBeenCalledWith({
      retailcrm_feed: expect.objectContaining({ id: "rcfeed_1", title: "Main" }),
    })
  })

  it("asks for the default fields, settings included, without a query config", async () => {
    const { container, feedGraph } = makeApiContainer({ feeds: [makeFeed()] })

    await feedRoute.GET(makeRequest(container, { params: { id: "rcfeed_1" } }), makeResponse() as any)

    const [{ fields }] = feedGraph.mock.calls[0]
    expect(fields).toEqual(expect.arrayContaining(["id", "file_key", "last_error", "last_error_at", "settings"]))
  })

  it("fails for an unknown feed", async () => {
    const { container } = makeApiContainer()

    await expect(
      feedRoute.GET(makeRequest(container, { params: { id: "rcfeed_missing" } }), makeResponse() as any)
    ).rejects.toMatchObject({ type: "not_found" })
  })
})

describe("POST /admin/retailcrm-feeds/:id", () => {
  it("saves the changes, settings included, and returns the fresh feed", async () => {
    const { container, feedService } = makeApiContainer({
      feeds: [makeFeed({ id: "rcfeed_1", title: "Old" })],
    })
    const settings = {
      shop_name: "Gorgo Store",
      sales_channel_id: "sc_other",
      currency_code: "eur",
      weight_unit: "kg",
      dimension_unit: "mm",
    }
    const res = makeResponse()

    await feedRoute.POST(
      makeRequest(container, { params: { id: "rcfeed_1" }, validatedBody: { title: "New", settings } }),
      res as any
    )

    expect(feedService.updateRetailcrmFeeds).toHaveBeenCalledWith([{ title: "New", settings, id: "rcfeed_1" }])
    expect(feedService.feeds.get("rcfeed_1")).toMatchObject({ title: "New", settings })
    expect(res.json).toHaveBeenCalledWith({
      retailcrm_feed: expect.objectContaining({ id: "rcfeed_1", title: "New", settings }),
    })
  })

  it("takes the id from the path, not from the body", async () => {
    const { container, feedService } = makeApiContainer({
      feeds: [makeFeed({ id: "rcfeed_1" }), makeFeed({ id: "rcfeed_2", title: "Other" })],
    })

    await feedRoute.POST(
      makeRequest(container, { params: { id: "rcfeed_1" }, validatedBody: { is_active: false, id: "rcfeed_2" } }),
      makeResponse() as any
    )

    expect(feedService.feeds.get("rcfeed_1")!.is_active).toBe(false)
    expect(feedService.feeds.get("rcfeed_2")!.is_active).toBe(true)
  })

  it("fails for an unknown feed", async () => {
    const { container } = makeApiContainer()

    await expect(
      feedRoute.POST(
        makeRequest(container, { params: { id: "rcfeed_missing" }, validatedBody: { title: "x" } }),
        makeResponse() as any
      )
    ).rejects.toBeDefined()
  })
})

describe("DELETE /admin/retailcrm-feeds/:id", () => {
  it("soft-deletes the feed and its file", async () => {
    const { container, feedService, fileService } = makeApiContainer({
      feeds: [makeFeed({ id: "rcfeed_1", file_key: "1700000000001-main.xml" })],
    })
    const res = makeResponse()

    await feedRoute.DELETE(makeRequest(container, { params: { id: "rcfeed_1" } }), res as any)

    expect(feedService.softDeleteRetailcrmFeeds).toHaveBeenCalledWith(["rcfeed_1"])
    expect(fileService.deleteFiles).toHaveBeenCalledWith(["1700000000001-main.xml"])
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ id: "rcfeed_1", object: "retailcrm_feed", deleted: true })
  })
})

describe("POST /admin/retailcrm-feeds/:id/launch", () => {
  it("generates the feed right away and returns it with the result", async () => {
    const { container, fileService, feedService } = makeApiContainer({
      feeds: [makeFeed({ id: "rcfeed_1", file_name: "main", is_active: false })],
    })
    const res = makeResponse()

    await launchRoute.POST(makeRequest(container, { params: { id: "rcfeed_1" } }), res as any)

    const file = onlyFile(fileService)
    expect(file.filename).toBe("main.xml")
    expect(feedService.feeds.get("rcfeed_1")!.file_key).toBe(file.key)
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({
      retailcrm_feed: expect.objectContaining({ id: "rcfeed_1", file_key: file.key, last_error: null }),
      result: expect.objectContaining({ id: "rcfeed_1", status: "generated", file_key: file.key }),
    })
  })

  it("answers 404 for an unknown feed without running anything", async () => {
    const { container, fileService } = makeApiContainer()

    await expect(
      launchRoute.POST(makeRequest(container, { params: { id: "rcfeed_missing" } }), makeResponse() as any)
    ).rejects.toMatchObject({ type: "not_found", message: expect.stringContaining("rcfeed_missing") })
    expect(fileService.getUploadStream).not.toHaveBeenCalled()
  })

  it("answers 400 for a feed without settings, before running", async () => {
    const { container, fileService } = makeApiContainer({
      feeds: [makeFeed({ id: "rcfeed_1", settings: null })],
    })

    await expect(
      launchRoute.POST(makeRequest(container, { params: { id: "rcfeed_1" } }), makeResponse() as any)
    ).rejects.toMatchObject({
      type: "invalid_data",
      message: "Settings incomplete: choose a sales channel and a currency",
    })
    expect(fileService.getUploadStream).not.toHaveBeenCalled()
  })

  it("answers 400 when the sales channel or the currency is missing", async () => {
    const { container } = makeApiContainer({
      feeds: [makeFeed({ id: "rcfeed_1", settings: { shop_name: "Gorgo", currency_code: "rub" } })],
    })

    await expect(
      launchRoute.POST(makeRequest(container, { params: { id: "rcfeed_1" } }), makeResponse() as any)
    ).rejects.toMatchObject({ type: "invalid_data", message: expect.stringContaining("Settings incomplete") })
  })

  it("answers 400 with the reason when the settings are invalid", async () => {
    const { container } = makeApiContainer({
      feeds: [
        makeFeed({
          id: "rcfeed_1",
          settings: { sales_channel_id: "sc_main", currency_code: "RUB" },
        }),
      ],
    })

    await expect(
      launchRoute.POST(makeRequest(container, { params: { id: "rcfeed_1" } }), makeResponse() as any)
    ).rejects.toMatchObject({
      type: "invalid_data",
      message: expect.stringContaining("Settings invalid: currency_code"),
    })
  })

  it("reports a failed generation with its error and keeps the feed without a file", async () => {
    const { container, feedService, logger } = makeApiContainer({
      feeds: [makeFeed({ id: "rcfeed_1" })],
      failUploadAfter: 0,
    })
    const res = makeResponse()

    await launchRoute.POST(makeRequest(container, { params: { id: "rcfeed_1" } }), res as any)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({
      retailcrm_feed: expect.objectContaining({
        id: "rcfeed_1",
        file_key: null,
        last_error: "upload failed",
        last_error_at: expect.any(Date),
      }),
      result: { id: "rcfeed_1", status: "failed", error: "upload failed" },
    })
    expect(feedService.feeds.get("rcfeed_1")!.last_error).toBe("upload failed")
    expect(logger.error).toHaveBeenCalled()
  })

  it("reports a busy feed when another run holds it", async () => {
    const { container, locking, fileService } = makeApiContainer({
      feeds: [makeFeed({ id: "rcfeed_1" })],
    })
    locking.held.add(retailcrmFeedLockKey("rcfeed_1"))
    const res = makeResponse()

    await launchRoute.POST(makeRequest(container, { params: { id: "rcfeed_1" } }), res as any)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({
      retailcrm_feed: expect.objectContaining({ id: "rcfeed_1", file_key: null }),
      result: { id: "rcfeed_1", status: "busy" },
    })
    expect(fileService.getUploadStream).not.toHaveBeenCalled()
  })
})

describe("POST /admin/retailcrm-feeds/:id/delete-file", () => {
  it("deletes the file, clears the feed and returns it", async () => {
    const { container, fileService, feedService } = makeApiContainer({
      feeds: [
        makeFeed({
          id: "rcfeed_1",
          file_key: "1700000000001-main.xml",
          last_export_at: new Date("2026-10-01T10:00:00.000Z"),
        }),
      ],
    })
    const res = makeResponse()

    await deleteFileRoute.POST(makeRequest(container, { params: { id: "rcfeed_1" } }), res as any)

    expect(fileService.deleteFiles).toHaveBeenCalledWith(["1700000000001-main.xml"])
    expect(feedService.feeds.get("rcfeed_1")).toMatchObject({ file_key: null, last_export_at: null })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({
      retailcrm_feed: expect.objectContaining({ id: "rcfeed_1", file_key: null, last_export_at: null }),
    })
  })

  it("does nothing for a feed that has no file", async () => {
    const { container, fileService } = makeApiContainer({ feeds: [makeFeed({ id: "rcfeed_1" })] })
    const res = makeResponse()

    await deleteFileRoute.POST(makeRequest(container, { params: { id: "rcfeed_1" } }), res as any)

    expect(fileService.deleteFiles).not.toHaveBeenCalledWith(expect.arrayContaining([expect.any(String)]))
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it("fails for an unknown feed", async () => {
    const { container } = makeApiContainer()

    await expect(
      deleteFileRoute.POST(makeRequest(container, { params: { id: "rcfeed_missing" } }), makeResponse() as any)
    ).rejects.toMatchObject({ type: "not_found" })
  })
})
