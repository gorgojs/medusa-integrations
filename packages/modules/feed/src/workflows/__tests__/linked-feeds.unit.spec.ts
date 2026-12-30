jest.mock("@gorgo/telemetry", () => ({
  createTelemetryClient: () => ({ track: () => {} }),
}))

import { asValue } from "@medusajs/framework/awilix"

import { resetLinkedFeedReports } from "../../lib/linked"
import { runFeedsWorkflow } from "../run-feeds"
import {
  makeContainer,
  makeFeed,
  makeIntegrationService,
  makeRegistration,
  manyProducts,
  onlyFile,
  parseFeed,
} from "./fakes"

const KEY = "int_test-feed_shop"
const catalog = { products: manyProducts(2) }
const options = {
  file_name: "from-integration",
  schedule: 60,
  shop_name: "Shop",
  sales_channel_id: "sc_main",
  currency_code: "rub",
}
const linked = makeRegistration({ integration: "shop" })
const row = (overrides = {}) =>
  makeFeed({
    id: "feed_linked",
    integration_id: KEY,
    title: null,
    file_name: "from-integration",
    schedule: 60,
    settings: null,
    last_export_at: new Date(),
    ...overrides,
  })

const run = async (config: Parameters<typeof makeContainer>[0]) => {
  const deps = makeContainer({ registrations: [linked], catalog, ...config })
  const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })
  return { ...deps, result, rows: [...deps.feedService.feeds.values()] }
}

beforeEach(resetLinkedFeedReports)

describe("feeds linked to an integration", () => {
  it("creates the feed of a ready integration and generates it with its settings", async () => {
    const { rows, result, fileService } = await run({ integrations: { [KEY]: { options } } })

    expect(rows).toEqual([
      expect.objectContaining({
        provider_id: "fd_test-feed_default",
        integration_id: KEY,
        file_name: "from-integration",
        schedule: 60,
        is_active: true,
        settings: null,
      }),
    ])
    expect(result).toEqual([expect.objectContaining({ status: "generated", items: 2 })])
    const file = onlyFile(fileService)
    expect(file.filename).toBe("from-integration.jsonl")
    expect(parseFeed(file.content).header.shop).toBe("Shop")
  })

  it("follows a changed file name and schedule", async () => {
    const { rows } = await run({
      feeds: [row({ file_name: "old", schedule: 30, is_active: false })],
      integrations: { [KEY]: { options } },
    })
    expect(rows).toEqual([
      expect.objectContaining({
        id: "feed_linked",
        file_name: "from-integration",
        schedule: 60,
        is_active: true,
      }),
    ])
  })

  it("writes nothing when nothing changed", async () => {
    const { feedService } = await run({
      feeds: [row()],
      integrations: { [KEY]: { options } },
    })
    expect(feedService.updateFeeds).not.toHaveBeenCalled()
    expect(feedService.createFeeds).not.toHaveBeenCalled()
  })

  it("ignores settings stored on the row", async () => {
    const { fileService } = await run({
      feeds: [row({ last_export_at: null, settings: { shop_name: "Row", sales_channel_id: "sc_x" } })],
      integrations: { [KEY]: { options } },
    })
    expect(parseFeed(onlyFile(fileService).content).header.shop).toBe("Shop")
  })

  it.each([
    ["disabled", { is_enabled: false, options }],
    ["incomplete", { is_complete: false, options }],
  ])("stops the feed of a %s integration and keeps its file", async (_label, integration) => {
    const { rows, result, fileService } = await run({
      feeds: [row({ file_key: "kept.jsonl", last_export_at: null })],
      integrations: { [KEY]: integration },
    })
    expect(rows[0]).toMatchObject({ is_active: false, file_key: "kept.jsonl", last_error: null })
    expect(result).toEqual([])
    expect(fileService.deleteFiles).not.toHaveBeenCalled()
  })

  it("deletes the feed and its file when the integration's settings are deleted", async () => {
    const { rows, fileService, result } = await run({
      feeds: [row({ file_key: "gone.jsonl" })],
      integrations: { [KEY]: null },
    })
    expect(rows[0].deleted_at).toBeInstanceOf(Date)
    expect(fileService.deleteFiles).toHaveBeenCalledWith(["gone.jsonl"])
    expect(result).toEqual([])
  })

  it.each([
    ["disabled", { is_enabled: false }],
    ["never set up", null],
  ])("creates no feed for an integration that is %s", async (_label, integration) => {
    const { rows } = await run({ integrations: { [KEY]: integration } })
    expect(rows).toEqual([])
  })

  it.each([
    ["is not installed", undefined, "the Integration Module is not installed"],
    ["does not have the integration", {}, `"${KEY}" is not registered`],
  ])("reports when the Integration Module %s", async (_label, integrations, message) => {
    const { rows, logger, result } = await run({
      feeds: [row({ last_export_at: null, file_key: "kept.jsonl" })],
      integrations,
    })
    expect(rows[0]).toMatchObject({
      is_active: false,
      file_key: "kept.jsonl",
      last_error: expect.stringContaining(message),
      last_error_at: expect.any(Date),
    })
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining(message))
    expect(result).toEqual([])
  })

  it("logs the same problem once, not every minute", async () => {
    const deps = makeContainer({ registrations: [linked], integrations: {} })
    await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })
    await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })
    expect(deps.logger.error).toHaveBeenCalledTimes(1)
  })

  it("still generates the module's own feeds when a link is wrong", async () => {
    const { result } = await run({
      registrations: [linked, makeRegistration({ id: "own" })],
      feeds: [makeFeed({ provider_id: "fd_test-feed_own" })],
      integrations: {},
    })
    expect(result).toEqual([expect.objectContaining({ id: "feed_1", status: "generated" })])
  })

  it("clears the error once the integration is back", async () => {
    const { rows } = await run({
      feeds: [row({ is_active: false, last_error: "gone", last_error_at: new Date() })],
      integrations: { [KEY]: { options } },
    })
    expect(rows[0]).toMatchObject({ is_active: true, last_error: null, last_error_at: null })
  })

  it("goes on when another process has just created the row", async () => {
    const other = makeRegistration({ id: "b", integration: "b" })
    const deps = makeContainer({
      registrations: [linked, other],
      integrations: { [KEY]: { options }, "int_test-feed_b": { options } },
      catalog,
    })
    deps.feedService.createFeeds.mockRejectedValueOnce(
      new Error("Feed with integration_id already exists.")
    )
    const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })

    expect(result).toHaveLength(1)
    expect([...deps.feedService.feeds.values()].map((feed) => feed.integration_id)).toEqual([
      "int_test-feed_b",
    ])
    expect(deps.logger.warn).toHaveBeenCalledWith(expect.stringContaining("already exists"))
  })

  it("keeps the file when the integration is disabled mid-run, and stops at the next one", async () => {
    const integrations: any = { [KEY]: { options } }
    const deps = makeContainer({
      registrations: [linked],
      feeds: [row({ last_export_at: null })],
      integrations,
      catalog,
    })
    const upload = deps.fileService.getUploadStream.getMockImplementation()!
    deps.fileService.getUploadStream.mockImplementationOnce(async (input) => {
      deps.integrationService.stored[KEY] = { is_enabled: false, options }
      return upload(input)
    })

    const first = await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })
    expect(first.result[0]).toMatchObject({ status: "generated" })
    expect(deps.feedService.feeds.get("feed_linked")!.file_key).toBeTruthy()

    await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })
    expect(deps.feedService.feeds.get("feed_linked")).toMatchObject({
      is_active: false,
      file_key: expect.any(String),
    })
  })

  it("does not bring back a feed whose integration was deleted mid-run", async () => {
    const deps = makeContainer({
      registrations: [linked],
      feeds: [row({ last_export_at: null })],
      integrations: { [KEY]: { options } },
      catalog,
    })
    const upload = deps.fileService.getUploadStream.getMockImplementation()!
    deps.fileService.getUploadStream.mockImplementationOnce(async (input) => {
      deps.integrationService.stored[KEY] = null
      await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })
      return upload(input)
    })

    await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })

    expect([...deps.feedService.feeds.values()].filter((feed) => !feed.deleted_at)).toEqual([])
    expect(deps.fileService.files.size).toBe(0)
  })

  it("warns once when the integration exists but the feed is not linked to it", async () => {
    const deps = makeContainer({
      registrations: [makeRegistration()],
      integrations: { "int_test-feed_default": { options } },
    })
    await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })
    await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })
    expect(deps.logger.warn).toHaveBeenCalledTimes(1)
    expect(deps.logger.warn).toHaveBeenCalledWith(expect.stringContaining('options: { id: "default" }'))
  })

  describe("when the Integration Module cannot be used", () => {
    const own = makeRegistration({ id: "own" })
    const runWith = async (integration: unknown) => {
      const deps = makeContainer({
        registrations: [linked, own],
        feeds: [makeFeed({ provider_id: own.provider_id })],
        catalog,
      })
      deps.container.register({ integration: asValue(integration) })
      await runFeedsWorkflow(deps.container).run({ input: { ids: [] } })
      const { result } = await runFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })
      return { ...deps, result }
    }

    it("takes another module under its key for a missing one", async () => {
      const { result, logger } = await runWith({ listIntegrations: async () => [] })

      expect(result).toMatchObject([{ id: "feed_1", status: "generated" }])
      expect(logger.error).toHaveBeenCalledTimes(1)
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining("the Integration Module is not installed")
      )
    })

    it("still generates the module's own feeds when an integration provider is broken", async () => {
      const { result, logger } = await runWith({
        ...makeIntegrationService({}),
        hasProviderId: () => {
          throw new Error("payment provider: no key")
        },
      })

      expect(result).toMatchObject([{ id: "feed_1", status: "generated" }])
      expect(logger.error).toHaveBeenCalledTimes(1)
      expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("payment provider: no key"))
    })
  })
})
