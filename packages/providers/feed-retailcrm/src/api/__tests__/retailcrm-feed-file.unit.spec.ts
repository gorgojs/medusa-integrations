jest.mock(
  "@gorgo/telemetry",
  () => ({ createTelemetryClient: () => ({ track: () => {} }) }),
  { virtual: true }
)

import { GET } from "../retailcrm-feeds/[id]/[fileName]/route"
import { makeFeed } from "../../workflows/__tests__/fakes"
import {
  finished,
  makeApiContainer,
  makeDownloadStream,
  makeRequest,
  makeStreamResponse,
} from "./helpers"

const FILE_KEY = "1700000000001-main.xml"

function exported(overrides: Parameters<typeof makeFeed>[0] = {}) {
  const deps = makeApiContainer({
    feeds: [makeFeed({ id: "rcfeed_1", file_name: "main", file_key: FILE_KEY, ...overrides })],
  })
  const getDownloadStream = jest.fn(async (_key: string) =>
    makeDownloadStream(["<yml_catalog>", "<shop/>", "</yml_catalog>"])
  )
  Object.assign(deps.fileService, { getDownloadStream })
  return { ...deps, getDownloadStream }
}

async function download(
  deps: ReturnType<typeof exported>,
  id = "rcfeed_1",
  fileName = "main.xml"
) {
  const res = makeStreamResponse()
  await GET(makeRequest(deps.container, { params: { id, fileName } }), res as any)
  return res
}

describe("GET /retailcrm-feeds/:id/:fileName", () => {
  it("streams the file with the XML headers", async () => {
    const deps = exported()

    const res = await download(deps)
    await finished(res)

    expect(deps.getDownloadStream).toHaveBeenCalledWith(FILE_KEY)
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/xml; charset=utf-8")
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", 'inline; filename="main.xml"')
    expect(res.body()).toBe("<yml_catalog><shop/></yml_catalog>")
    expect(res.status).not.toHaveBeenCalled()
    expect(deps.logger.error).not.toHaveBeenCalled()
  })

  it("answers 404 when the feed does not exist", async () => {
    const deps = exported()

    const res = await download(deps, "rcfeed_missing")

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

  it.each(["other.xml", "main", "main.xml.gz", "MAIN.xml", "main.xmlx"])(
    "answers 404 for the file name %p",
    async (fileName) => {
      const deps = exported()

      const res = await download(deps, "rcfeed_1", fileName)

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
      expect.stringMatching(/rcfeed_1.*connection reset/)
    )
  })

  it("stops reading and does not log an error when the client goes away", async () => {
    const deps = exported()
    const source = makeDownloadStream(["a", "b", "c"])
    deps.getDownloadStream.mockResolvedValueOnce(source)

    const res = makeStreamResponse()
    await GET(makeRequest(deps.container, { params: { id: "rcfeed_1", fileName: "main.xml" } }), res as any)
    res.destroy()
    await finished(res)
    await new Promise((resolve) => setImmediate(resolve))

    expect(source.destroyed).toBe(true)
    expect(deps.logger.error).not.toHaveBeenCalled()
    expect(deps.logger.debug).toHaveBeenCalledWith(expect.stringContaining("closed the connection"))
  })
})
