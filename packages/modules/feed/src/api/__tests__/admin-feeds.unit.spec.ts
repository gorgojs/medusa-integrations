jest.mock("@gorgo/telemetry", () => ({
  createTelemetryClient: () => ({ track: () => {} }),
}))

import { makeFeed, makeRegistration, onlyFile } from "../../workflows/__tests__/fakes"
import { feedLockKey } from "../../workflows/steps/generate-feeds"
import * as deleteFileRoute from "../admin/feeds/[id]/delete-file/route"
import * as launchRoute from "../admin/feeds/[id]/launch/route"
import * as feedRoute from "../admin/feeds/[id]/route"
import * as providersRoute from "../admin/feeds/providers/route"
import * as feedsRoute from "../admin/feeds/route"
import { makeApiContainer, makeRequest, makeResponse } from "./helpers"

type Handler = (req: any, res: any) => Promise<unknown>

const call = async (handler: Handler, container: unknown, extra: Record<string, unknown> = {}) => {
  const res = makeResponse()
  await handler(makeRequest(container, extra), res)
  return res.json.mock.calls[0][0]
}
const byId = { params: { id: "feed_1" } }

describe("GET /admin/feeds", () => {
  const list = (container: unknown, filterableFields = {}) =>
    call(feedsRoute.GET, container, {
      filterableFields,
      queryConfig: { fields: ["id"], pagination: { take: 20, skip: 0 } },
    })

  it("lists the feeds with the paging, the newest first", async () => {
    const { container, feedGraph } = makeApiContainer({
      feeds: [makeFeed({ id: "feed_1" }), makeFeed({ id: "feed_2" })],
    })
    expect(await list(container)).toMatchObject({
      feeds: [{ id: "feed_1" }, { id: "feed_2" }],
      count: 2,
      limit: 20,
      offset: 0,
    })
    expect(feedGraph.mock.calls[0][0].pagination).toEqual({
      take: 20,
      skip: 0,
      order: { created_at: "DESC" },
    })
  })

  it("adds the public path and whether a provider serves the feed", async () => {
    const { container } = makeApiContainer({
      feeds: [
        makeFeed({ id: "feed_1", file_key: "1-main.jsonl" }),
        makeFeed({ id: "feed_2" }),
        makeFeed({
          id: "feed_3",
          provider_id: "fd_gone_default",
          file_name: "фид 1",
          file_key: "1.xml.gz",
        }),
      ],
    })
    expect((await list(container)).feeds).toMatchObject([
      { id: "feed_1", provider_connected: true, public_path: "/feeds/feed_1/main.jsonl" },
      { id: "feed_2", provider_connected: true, public_path: null },
      {
        id: "feed_3",
        provider_connected: false,
        public_path: "/feeds/feed_3/%D1%84%D0%B8%D0%B4%201.xml",
      },
    ])
  })

  it("separates linked feeds from the ones of Settings → Feeds", async () => {
    const { container } = makeApiContainer({
      registrations: [makeRegistration(), makeRegistration({ id: "l", integration: "shop" })],
      feeds: [
        makeFeed({ id: "feed_own" }),
        makeFeed({ id: "feed_linked", provider_id: "fd_test-feed_l", integration_id: "int_test-feed_shop" }),
        makeFeed({ id: "feed_orphan", integration_id: "int_test-feed_gone" }),
      ],
    })
    const ids = async (linked: boolean) =>
      (await list(container, { linked })).feeds.map((feed: any) => feed.id)

    expect(await ids(false)).toEqual(["feed_orphan", "feed_own"])
    expect(await ids(true)).toEqual(["feed_linked"])
  })

  it("keeps the other filters next to the mode", async () => {
    const { container } = makeApiContainer({
      registrations: [makeRegistration({ integration: "shop" })],
      feeds: [
        makeFeed({ id: "feed_1", provider_id: "fd_a_default" }),
        makeFeed({ id: "feed_2", provider_id: "fd_b_default" }),
      ],
    })
    const { feeds } = await list(container, { linked: false, provider_id: "fd_a_default" })
    expect(feeds.map((feed: any) => feed.id)).toEqual(["feed_1"])
  })

  it("lists every feed as not linked when no registration is linked", async () => {
    const { container } = makeApiContainer({
      feeds: [makeFeed({ id: "feed_1" }), makeFeed({ id: "feed_2", integration_id: "int_x_y" })],
    })
    expect((await list(container, { linked: false })).feeds).toHaveLength(2)
    expect((await list(container, { linked: true })).feeds).toHaveLength(0)
  })
})

describe("POST /admin/feeds", () => {
  it("creates the feed from the body and returns it", async () => {
    const { container, feedService } = makeApiContainer()
    const body = { provider_id: "fd_test-feed_default", title: "Main", file_name: "main" }
    const { feed } = await call(feedsRoute.POST, container, { validatedBody: body })
    expect(feedService.createFeeds).toHaveBeenCalledWith([body])
    expect(feed).toMatchObject({ ...body, provider_connected: true, public_path: null })
  })
})

describe("GET /admin/feeds/providers", () => {
  it("describes every registered format", async () => {
    const { container } = makeApiContainer({ registrations: [makeRegistration({ id: "a" })] })
    expect(await call(providersRoute.GET, container)).toEqual({
      providers: [
        {
          provider_id: "fd_test-feed_a",
          identifier: "test-feed",
          instance_id: "a",
          integration_id: null,
          error: null,
          descriptor: expect.objectContaining({
            displayName: "test.name",
            options: expect.objectContaining({ shop_name: expect.any(Object) }),
            sections: [expect.objectContaining({ id: "main" })],
          }),
        },
      ],
    })
  })

  it("reports a link that does not work", async () => {
    const { container } = makeApiContainer({
      registrations: [makeRegistration({ integration: "typo" })],
      integrations: { "int_test-feed_shop": null },
    })
    const { providers } = await call(providersRoute.GET, container)
    expect(providers[0]).toMatchObject({
      integration_id: "int_test-feed_typo",
      error: expect.stringContaining('"int_test-feed_typo" is not registered'),
    })
  })
})

describe("/admin/feeds/:id", () => {
  it("returns the feed with its settings", async () => {
    const { container } = makeApiContainer({ feeds: [makeFeed()] })
    const { feed } = await call(feedRoute.GET, container, byId)
    expect(feed).toMatchObject({ id: "feed_1", settings: { sales_channel_id: "sc_main" } })
  })

  it("fails for an unknown feed", async () => {
    const { container } = makeApiContainer()
    await expect(call(feedRoute.GET, container, byId)).rejects.toMatchObject({ type: "not_found" })
    await expect(
      call(feedRoute.POST, container, { ...byId, validatedBody: { title: "x" } })
    ).rejects.toMatchObject({ type: "not_found" })
  })

  it("saves the changes and returns the fresh feed", async () => {
    const { container, feedService } = makeApiContainer({ feeds: [makeFeed()] })
    const settings = { shop_name: "Shop", sales_channel_id: "sc_other", currency_code: "eur" }
    const { feed } = await call(feedRoute.POST, container, {
      ...byId,
      validatedBody: { title: "New", settings },
    })
    expect(feedService.updateFeeds).toHaveBeenCalledWith([{ title: "New", settings, id: "feed_1" }])
    expect(feed).toMatchObject({ title: "New", settings })
  })

  it("changes the schedule of a feed whose old file name would not pass today", async () => {
    const { container } = makeApiContainer({ feeds: [makeFeed({ file_name: "фид 1" })] })
    const { feed } = await call(feedRoute.POST, container, {
      ...byId,
      validatedBody: { schedule: 60 },
    })
    expect(feed).toMatchObject({ schedule: 60, file_name: "фид 1" })
  })

  it("deletes the feed and its file", async () => {
    const { container, feedService, fileService } = makeApiContainer({
      feeds: [makeFeed({ file_key: "1-main.jsonl" })],
    })
    expect(await call(feedRoute.DELETE, container, byId)).toEqual({
      id: "feed_1",
      object: "feed",
      deleted: true,
    })
    expect(feedService.softDeleteFeeds).toHaveBeenCalledWith(["feed_1"])
    expect(fileService.deleteFiles).toHaveBeenCalledWith(["1-main.jsonl"])
  })
})

describe("POST /admin/feeds/:id/launch", () => {
  it("generates the feed right away and returns it with the result", async () => {
    const { container, fileService } = makeApiContainer({ feeds: [makeFeed({ is_active: false })] })
    const { feed, result } = await call(launchRoute.POST, container, byId)
    const file = onlyFile(fileService)
    expect(feed).toMatchObject({ file_key: file.key, last_error: null })
    expect(result).toMatchObject({ id: "feed_1", status: "generated", file_key: file.key })
  })

  it("answers 404 for an unknown feed", async () => {
    const { container } = makeApiContainer()
    await expect(call(launchRoute.POST, container, byId)).rejects.toMatchObject({
      type: "not_found",
      message: expect.stringContaining("feed_1"),
    })
  })

  it.each([
    [{ settings: null }, "invalid_data", "Settings incomplete: sales_channel_id"],
    [{ provider_id: "fd_gone_default" }, "not_allowed", "not registered"],
  ])("answers 400 for %j before running", async (overrides, type, message) => {
    const { container, fileService } = makeApiContainer({ feeds: [makeFeed(overrides)] })
    await expect(call(launchRoute.POST, container, byId)).rejects.toMatchObject({
      type,
      message: expect.stringContaining(message),
    })
    expect(fileService.getUploadStream).not.toHaveBeenCalled()
  })

  it("answers 400 for a linked feed whose integration is disabled", async () => {
    const { container } = makeApiContainer({
      registrations: [makeRegistration({ integration: "shop" })],
      integrations: { "int_test-feed_shop": { is_enabled: false } },
      feeds: [makeFeed({ integration_id: "int_test-feed_shop" })],
    })
    await expect(call(launchRoute.POST, container, byId)).rejects.toMatchObject({
      type: "invalid_data",
      message: expect.stringContaining("disabled or not filled in"),
    })
  })

  it("reports a failed generation with its error", async () => {
    const { container } = makeApiContainer({ feeds: [makeFeed()], failUploadAfter: 0 })
    expect(await call(launchRoute.POST, container, byId)).toMatchObject({
      feed: { file_key: null, last_error: "upload failed" },
      result: { id: "feed_1", status: "failed", error: "upload failed" },
    })
  })

  it("reports a busy feed when another run holds it", async () => {
    const { container, locking } = makeApiContainer({ feeds: [makeFeed()] })
    locking.held.add(feedLockKey("feed_1"))
    expect(await call(launchRoute.POST, container, byId)).toMatchObject({
      result: { id: "feed_1", status: "busy" },
    })
  })
})

describe("POST /admin/feeds/:id/delete-file", () => {
  it("deletes the file, clears the feed and returns it", async () => {
    const { container, fileService } = makeApiContainer({
      feeds: [makeFeed({ file_key: "1-main.jsonl", last_export_at: new Date() })],
    })
    const { feed } = await call(deleteFileRoute.POST, container, byId)
    expect(fileService.deleteFiles).toHaveBeenCalledWith(["1-main.jsonl"])
    expect(feed).toMatchObject({ file_key: null, last_export_at: null, public_path: null })
  })

  it("fails for an unknown feed", async () => {
    const { container } = makeApiContainer()
    await expect(call(deleteFileRoute.POST, container, byId)).rejects.toMatchObject({
      type: "not_found",
    })
  })
})
