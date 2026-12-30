jest.mock("@gorgo/telemetry", () => ({
  createTelemetryClient: () => ({ track: () => {} }),
}))

import { gzipSync } from "zlib"

import { GET } from "../feeds/[id]/[fileName]/route"
import { makeFeed } from "../../workflows/__tests__/fakes"
import {
  finished,
  makeApiContainer,
  makeDownloadStream,
  makeRequest,
  makeStreamResponse,
} from "./helpers"

const FILE_KEY = "1700000000001-main.jsonl"

function exported(overrides: Parameters<typeof makeFeed>[0] = {}) {
  const deps = makeApiContainer({
    feeds: [makeFeed({ id: "feed_1", file_name: "main", file_key: FILE_KEY, ...overrides })],
  })
  const getDownloadStream = jest.fn(async (_key: string) =>
    makeDownloadStream(["<yml_catalog>", "<shop/>", "</yml_catalog>"])
  )
  Object.assign(deps.fileService, { getDownloadStream })
  return { ...deps, getDownloadStream }
}

async function download(
  deps: ReturnType<typeof exported>,
  id = "feed_1",
  fileName = "main.jsonl"
) {
  const res = makeStreamResponse()
  await GET(makeRequest(deps.container, { params: { id, fileName } }), res as any)
  return res
}

describe("GET /feeds/:id/:fileName", () => {
  it("streams the file with the headers of its type", async () => {
    const deps = exported()

    const res = await download(deps)
    await finished(res)

    expect(deps.getDownloadStream).toHaveBeenCalledWith(FILE_KEY)
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/x-ndjson; charset=utf-8")
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", 'inline; filename="main.jsonl"')
    expect(res.body()).toBe("<yml_catalog><shop/></yml_catalog>")
    expect(res.status).not.toHaveBeenCalled()
    expect(deps.logger.error).not.toHaveBeenCalled()
  })

  it("answers 404 when the feed does not exist", async () => {
    const deps = exported()

    const res = await download(deps, "feed_missing")

    expect(res.status).toHaveBeenCalledWith(404)
    expect(res.json).toHaveBeenCalledWith({ message: "Feed file not found" })
    expect(deps.getDownloadStream).not.toHaveBeenCalled()
    expect(res.setHeader).not.toHaveBeenCalled()
  })

  it("answers 404 when the feed has no file yet", async () => {
    const deps = exported({ file_key: null })

    const res = await download(deps)

    expect(res.status).toHaveBeenCalledWith(404)
    expect(deps.getDownloadStream).not.toHaveBeenCalled()
  })

  it.each(["other.jsonl", "main", "main.jsonl.gz", "MAIN.jsonl", "main.jsonlx"])(
    "answers 404 for the file name %p",
    async (fileName) => {
      const deps = exported()

      const res = await download(deps, "feed_1", fileName)

      expect(res.status).toHaveBeenCalledWith(404)
      expect(deps.getDownloadStream).not.toHaveBeenCalled()
    }
  )

  it("answers 404 for a deleted feed", async () => {
    const deps = exported({ deleted_at: new Date() })

    const res = await download(deps)

    expect(res.status).toHaveBeenCalledWith(404)
  })

  it("answers 500 and logs when the file cannot be opened", async () => {
    const deps = exported()
    deps.getDownloadStream.mockRejectedValueOnce(new Error("NoSuchKey"))

    const res = await download(deps)

    expect(res.status).toHaveBeenCalledWith(500)
    expect(res.json).toHaveBeenCalledWith({ message: "Could not read the feed file" })
    expect(res.setHeader).not.toHaveBeenCalled()
    expect(deps.logger.error).toHaveBeenCalledWith(expect.stringContaining("NoSuchKey"))
  })

  it("logs a stream error and destroys the response", async () => {
    const deps = exported()
    deps.getDownloadStream.mockResolvedValueOnce(
      makeDownloadStream(["<yml_catalog>"], new Error("connection reset"))
    )

    const res = await download(deps)
    await finished(res)

    expect(res.destroyed).toBe(true)
    expect(res.writableFinished).toBe(false)
    expect(deps.logger.error).toHaveBeenCalledTimes(1)
    expect(deps.logger.error).toHaveBeenCalledWith(
      expect.stringMatching(/feed_1.*connection reset/)
    )
  })

  it("stops reading and does not log an error when the client goes away", async () => {
    const deps = exported()
    const source = makeDownloadStream(["a", "b", "c"])
    deps.getDownloadStream.mockResolvedValueOnce(source)

    const res = makeStreamResponse()
    await GET(makeRequest(deps.container, { params: { id: "feed_1", fileName: "main.jsonl" } }), res as any)
    res.destroy()
    await finished(res)
    await new Promise((resolve) => setImmediate(resolve))

    expect(source.destroyed).toBe(true)
    expect(deps.logger.error).not.toHaveBeenCalled()
    expect(deps.logger.debug).toHaveBeenCalledWith(expect.stringContaining("closed the connection"))
  })

  describe("files of feed-yandex 0.4.0", () => {
    const legacy = (overrides: Parameters<typeof makeFeed>[0] = {}) =>
      exported({
        provider_id: "fd_yandex-feed_default",
        file_name: "фид 1",
        file_key: "1-%D1%84%D0%B8%D0%B4%201.xml.gz",
        ...overrides,
      })
    const gzipStream = (content: Buffer) => {
      const { Readable } = jest.requireActual("stream")
      return Readable.from([content])
    }

    it("unpacks the file and opens it by the decoded key", async () => {
      const deps = legacy()
      deps.getDownloadStream.mockResolvedValueOnce(gzipStream(gzipSync("<yml/>")))

      const res = await download(deps, "feed_1", "фид 1.xml")
      await finished(res)

      expect(deps.getDownloadStream).toHaveBeenCalledWith("1-фид 1.xml.gz")
      expect(res.body()).toBe("<yml/>")
      expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/xml; charset=utf-8")
    })

    it("sends a file name the header cannot hold as filename*", async () => {
      const deps = legacy()
      deps.getDownloadStream.mockResolvedValueOnce(gzipStream(gzipSync("<yml/>")))

      const res = await download(deps, "feed_1", "фид 1.xml")
      await finished(res)

      const [, header] = res.setHeader.mock.calls.find(([name]) => name === "Content-Disposition")!
      expect(header).toBe(
        "inline; filename=\"feed.xml\"; filename*=UTF-8''%D1%84%D0%B8%D0%B4%201.xml"
      )
    })

    it("breaks the download when the archive is damaged", async () => {
      const deps = legacy()
      deps.getDownloadStream.mockResolvedValueOnce(gzipStream(Buffer.from("not gzip")))

      const res = await download(deps, "feed_1", "фид 1.xml")
      await finished(res)

      expect(res.writableFinished).toBe(false)
      expect(deps.logger.error).toHaveBeenCalledTimes(1)
    })
  })
})
