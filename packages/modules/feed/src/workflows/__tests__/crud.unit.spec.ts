jest.mock("@gorgo/telemetry", () => ({
  createTelemetryClient: () => ({ track: () => {} }),
}))

import { createStep, createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"

import { createFeedsWorkflow } from "../create-feeds"
import { deleteFeedFileWorkflow } from "../delete-feed-file"
import { deleteFeedsWorkflow } from "../delete-feeds"
import { updateFeedsStep, updateFeedsWorkflow, type UpdateFeedInput } from "../update-feeds"
import { makeContainer, makeFeed, makeRegistration } from "./fakes"

const storeFile = (deps: ReturnType<typeof makeContainer>, key: string) =>
  deps.fileService.files.set(key, {
    key,
    filename: key,
    mimeType: "application/xml",
    access: "public",
    content: "<feed/>",
  })

describe("createFeedsWorkflow", () => {
  it("creates feeds", async () => {
    const deps = makeContainer()
    const { result } = await createFeedsWorkflow(deps.container).run({
      input: [{ provider_id: "fd_test-feed_default", title: "Main", file_name: "main", is_active: true, schedule: 60 }],
    })
    expect(result).toEqual([expect.objectContaining({ title: "Main", file_name: "main", is_active: true, schedule: 60 })])
    expect(deps.feedService.feeds.size).toBe(1)
  })

  it("stores settings that are not complete yet", async () => {
    const deps = makeContainer()
    const { result } = await createFeedsWorkflow(deps.container).run({
      input: [
        { provider_id: "fd_test-feed_default", title: "Main", file_name: "main", settings: { shop_name: "Shop", currency_code: "" } },
      ],
    })
    expect(result[0].settings).toEqual({ shop_name: "Shop" })
  })

  it.each([
    [{ provider_id: "fd_gone_default" }, "not registered"],
    [{ provider_id: "fd_test-feed_linked" }, "set up in the Integration Module"],
    [{ settings: { shop: "Shop" } }, "shop: unknown setting"],
    [{ settings: { currency_code: "RUB" } }, "Settings invalid: currency_code"],
  ])("refuses %j", async (input, message) => {
    const deps = makeContainer({
      registrations: [makeRegistration(), makeRegistration({ id: "linked", integration: "shop" })],
    })
    await expect(
      createFeedsWorkflow(deps.container).run({
        input: [{ provider_id: "fd_test-feed_default", title: "Main", file_name: "main", ...input } as any],
      })
    ).rejects.toMatchObject({ message: expect.stringContaining(message) })
    expect(deps.feedService.feeds.size).toBe(0)
  })
})

describe("updateFeedsWorkflow", () => {
  it("updates the given fields", async () => {
    const deps = makeContainer({ feeds: [makeFeed()] })
    const { result } = await updateFeedsWorkflow(deps.container).run({
      input: [{ id: "feed_1", title: "Renamed", is_active: false }],
    })
    expect(result[0]).toMatchObject({ id: "feed_1", title: "Renamed", is_active: false, file_name: "main" })
  })

  it("replaces the settings as a whole: one that is not sent is cleared", async () => {
    const deps = makeContainer({ feeds: [makeFeed()] })
    await updateFeedsWorkflow(deps.container).run({
      input: [{ id: "feed_1", settings: { sales_channel_id: "sc_other", currency_code: "" } }],
    })
    expect(deps.feedService.feeds.get("feed_1")!.settings).toEqual({
      shop_name: null,
      sales_channel_id: "sc_other",
      currency_code: null,
    })
  })

  it("puts the previous values back when a later step fails", async () => {
    const deps = makeContainer({ feeds: [makeFeed({ settings: { sales_channel_id: "sc_main" } })] })
    const failing = createWorkflow("feed-update-then-fail", (input: UpdateFeedInput[]) => {
      updateFeedsStep(input)
      createStep("feed-fail-step", async () => {
        throw new Error("later step failed")
      })()
      return new WorkflowResponse(input)
    })
    await expect(
      failing(deps.container).run({
        input: [{ id: "feed_1", title: "New", settings: { shop_name: "Shop", sales_channel_id: "sc_2" } }],
      })
    ).rejects.toMatchObject({ message: "later step failed" })
    expect(deps.feedService.feeds.get("feed_1")).toMatchObject({
      title: "Main feed",
      settings: { shop_name: null, sales_channel_id: "sc_main" },
    })
  })

  it("fails for a feed that does not exist", async () => {
    const deps = makeContainer()
    await expect(
      updateFeedsWorkflow(deps.container).run({ input: [{ id: "feed_missing", title: "X" }] })
    ).rejects.toMatchObject({ message: expect.stringContaining("not found") })
  })
})

describe("a linked feed", () => {
  const linked = () =>
    makeContainer({
      registrations: [makeRegistration({ integration: "shop" })],
      feeds: [makeFeed({ integration_id: "int_test-feed_shop", settings: null })],
    })
  const update = (deps: ReturnType<typeof makeContainer>, changes: Record<string, unknown>) =>
    updateFeedsWorkflow(deps.container).run({ input: [{ id: "feed_1", ...changes }] })

  it.each([
    { settings: { sales_channel_id: "sc_main" } },
    { file_name: "other" },
    { schedule: 60 },
    { is_active: false },
  ])("is not changed by %j: the integration holds it", async (changes) => {
    const deps = linked()
    await expect(update(deps, changes)).rejects.toMatchObject({
      type: "not_allowed",
      message: expect.stringContaining("int_test-feed_shop"),
    })
    expect(deps.feedService.updateFeeds).not.toHaveBeenCalled()
  })

  it("can be renamed", async () => {
    const deps = linked()
    await update(deps, { title: "Renamed" })
    expect(deps.feedService.feeds.get("feed_1")!.title).toBe("Renamed")
  })

  it("is not deleted while its integration is registered", async () => {
    const deps = linked()
    await expect(
      deleteFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })
    ).rejects.toMatchObject({ type: "not_allowed" })
    expect(deps.feedService.feeds.get("feed_1")!.deleted_at).toBeNull()
  })

  it("is deleted once no registration serves it", async () => {
    const deps = makeContainer({ feeds: [makeFeed({ integration_id: "int_test-feed_shop" })] })
    await deleteFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })
    expect(deps.feedService.feeds.get("feed_1")!.deleted_at).toBeInstanceOf(Date)
  })
})

describe("a feed no registration serves", () => {
  it.each([
    ["its format is gone from the config", { provider_id: "fd_gone_default" }],
    ["its format is no longer linked", { integration_id: "int_test-feed_shop" }],
  ])("keeps its settings when %s", async (_case, overrides) => {
    const deps = makeContainer({ feeds: [makeFeed(overrides)] })
    await expect(
      updateFeedsWorkflow(deps.container).run({ input: [{ id: "feed_1", settings: {} }] })
    ).rejects.toMatchObject({ message: expect.stringContaining("not registered") })
  })
})

describe("deleteFeedsWorkflow", () => {
  it("soft-deletes the feeds and deletes their files", async () => {
    const deps = makeContainer({
      feeds: [makeFeed({ file_key: "a.xml" }), makeFeed({ id: "feed_2", file_key: null })],
    })
    storeFile(deps, "a.xml")

    const { result } = await deleteFeedsWorkflow(deps.container).run({
      input: { ids: ["feed_1", "feed_2", "feed_missing"] },
    })

    expect(result).toEqual(["feed_1", "feed_2"])
    expect(deps.feedService.feeds.get("feed_1")!.deleted_at).toBeInstanceOf(Date)
    expect(deps.feedService.feeds.get("feed_2")!.deleted_at).toBeInstanceOf(Date)
    expect(deps.fileService.files.size).toBe(0)
    expect(deps.fileService.deleteFiles).toHaveBeenCalledWith(["a.xml"])
  })

  it("keeps the feeds deleted when a file cannot be deleted", async () => {
    const deps = makeContainer({ feeds: [makeFeed({ file_key: "a.xml" })] })
    deps.fileService.deleteFiles.mockRejectedValueOnce(new Error("s3 down"))

    await deleteFeedsWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })

    expect(deps.feedService.feeds.get("feed_1")!.deleted_at).toBeInstanceOf(Date)
    expect(deps.logger.warn).toHaveBeenCalledWith(expect.stringContaining("Could not delete a.xml: s3 down"))
  })

  it("does nothing for unknown ids", async () => {
    const deps = makeContainer()
    const { result } = await deleteFeedsWorkflow(deps.container).run({ input: { ids: ["x"] } })
    expect(result).toEqual([])
    expect(deps.feedService.softDeleteFeeds).not.toHaveBeenCalled()
    expect(deps.fileService.deleteFiles).not.toHaveBeenCalled()
  })
})

describe("deleteFeedFileWorkflow", () => {
  it("deletes the file and clears the file key and the export time", async () => {
    const deps = makeContainer({
      feeds: [makeFeed({ file_key: "a.xml", last_export_at: new Date() }), makeFeed({ id: "feed_2" })],
    })
    storeFile(deps, "a.xml")

    const { result } = await deleteFeedFileWorkflow(deps.container).run({
      input: { ids: ["feed_1", "feed_2"] },
    })

    expect(result).toEqual(["feed_1", "feed_2"])
    expect(deps.feedService.feeds.get("feed_1")).toMatchObject({ file_key: null, last_export_at: null })
    expect(deps.fileService.files.size).toBe(0)
    expect(deps.feedService.updateFeeds).toHaveBeenCalledTimes(1)
  })

  it("does nothing for a feed without a file", async () => {
    const deps = makeContainer({ feeds: [makeFeed()] })
    await deleteFeedFileWorkflow(deps.container).run({ input: { ids: ["feed_1"] } })
    expect(deps.feedService.updateFeeds).not.toHaveBeenCalled()
    expect(deps.fileService.deleteFiles).not.toHaveBeenCalled()
  })
})
