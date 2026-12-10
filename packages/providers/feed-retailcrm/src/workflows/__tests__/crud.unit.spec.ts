jest.mock(
  "@gorgo/telemetry",
  () => ({ createTelemetryClient: () => ({ track: () => {} }) }),
  { virtual: true }
)

import { createRetailcrmFeedsWorkflow } from "../create-retailcrm-feeds"
import { deleteRetailcrmFeedFileWorkflow } from "../delete-retailcrm-feed-file"
import { deleteRetailcrmFeedsWorkflow } from "../delete-retailcrm-feeds"
import { updateRetailcrmFeedsWorkflow } from "../update-retailcrm-feeds"
import { makeContainer, makeFeed } from "./fakes"

const storeFile = (deps: ReturnType<typeof makeContainer>, key: string) =>
  deps.fileService.files.set(key, {
    key,
    filename: key,
    mimeType: "application/xml",
    access: "public",
    content: "<yml_catalog/>",
  })

describe("createRetailcrmFeedsWorkflow", () => {
  it("creates feeds", async () => {
    const deps = makeContainer()
    const { result } = await createRetailcrmFeedsWorkflow(deps.container).run({
      input: [{ title: "Main", file_name: "main", is_active: true, schedule: 60 }],
    })
    expect(result).toEqual([expect.objectContaining({ title: "Main", file_name: "main", is_active: true, schedule: 60 })])
    expect(deps.feedService.feeds.size).toBe(1)
  })
})

describe("updateRetailcrmFeedsWorkflow", () => {
  it("updates the given fields", async () => {
    const deps = makeContainer({ feeds: [makeFeed()] })
    const { result } = await updateRetailcrmFeedsWorkflow(deps.container).run({
      input: [{ id: "rcfeed_1", title: "Renamed", is_active: false }],
    })
    expect(result[0]).toMatchObject({ id: "rcfeed_1", title: "Renamed", is_active: false, file_name: "main" })
  })

  it("fails for a feed that does not exist", async () => {
    const deps = makeContainer()
    await expect(
      updateRetailcrmFeedsWorkflow(deps.container).run({ input: [{ id: "rcfeed_missing", title: "X" }] })
    ).rejects.toMatchObject({ message: expect.stringContaining("not found") })
  })
})

describe("deleteRetailcrmFeedsWorkflow", () => {
  it("soft-deletes the feeds and deletes their files", async () => {
    const deps = makeContainer({
      feeds: [makeFeed({ file_key: "a.xml" }), makeFeed({ id: "rcfeed_2", file_key: null })],
    })
    storeFile(deps, "a.xml")

    const { result } = await deleteRetailcrmFeedsWorkflow(deps.container).run({
      input: { ids: ["rcfeed_1", "rcfeed_2", "rcfeed_missing"] },
    })

    expect(result).toEqual(["rcfeed_1", "rcfeed_2"])
    expect(deps.feedService.feeds.get("rcfeed_1")!.deleted_at).toBeInstanceOf(Date)
    expect(deps.feedService.feeds.get("rcfeed_2")!.deleted_at).toBeInstanceOf(Date)
    expect(deps.fileService.files.size).toBe(0)
    expect(deps.fileService.deleteFiles).toHaveBeenCalledWith(["a.xml"])
  })

  it("keeps the feeds deleted when a file cannot be deleted", async () => {
    const deps = makeContainer({ feeds: [makeFeed({ file_key: "a.xml" })] })
    deps.fileService.deleteFiles.mockRejectedValueOnce(new Error("s3 down"))

    await deleteRetailcrmFeedsWorkflow(deps.container).run({ input: { ids: ["rcfeed_1"] } })

    expect(deps.feedService.feeds.get("rcfeed_1")!.deleted_at).toBeInstanceOf(Date)
    expect(deps.logger.warn).toHaveBeenCalledWith(expect.stringContaining("could not delete a.xml: s3 down"))
  })

  it("does nothing for unknown ids", async () => {
    const deps = makeContainer()
    const { result } = await deleteRetailcrmFeedsWorkflow(deps.container).run({ input: { ids: ["x"] } })
    expect(result).toEqual([])
    expect(deps.feedService.softDeleteRetailcrmFeeds).not.toHaveBeenCalled()
    expect(deps.fileService.deleteFiles).not.toHaveBeenCalled()
  })
})

describe("deleteRetailcrmFeedFileWorkflow", () => {
  it("deletes the file and clears the file key and the export time", async () => {
    const deps = makeContainer({
      feeds: [makeFeed({ file_key: "a.xml", last_export_at: new Date() }), makeFeed({ id: "rcfeed_2" })],
    })
    storeFile(deps, "a.xml")

    const { result } = await deleteRetailcrmFeedFileWorkflow(deps.container).run({
      input: { ids: ["rcfeed_1", "rcfeed_2"] },
    })

    expect(result).toEqual(["rcfeed_1", "rcfeed_2"])
    expect(deps.feedService.feeds.get("rcfeed_1")).toMatchObject({ file_key: null, last_export_at: null })
    expect(deps.fileService.files.size).toBe(0)
    expect(deps.feedService.updateRetailcrmFeeds).toHaveBeenCalledTimes(1)
  })

  it("does nothing for a feed without a file", async () => {
    const deps = makeContainer({ feeds: [makeFeed()] })
    await deleteRetailcrmFeedFileWorkflow(deps.container).run({ input: { ids: ["rcfeed_1"] } })
    expect(deps.feedService.updateRetailcrmFeeds).not.toHaveBeenCalled()
    expect(deps.fileService.deleteFiles).not.toHaveBeenCalled()
  })
})
