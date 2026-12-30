jest.mock("@gorgo/telemetry", () => ({
  createTelemetryClient: () => ({ track: () => {} }),
}))

import { makeFeed, makeRegistration } from "../../workflows/__tests__/fakes"
import { publicFeedPath, servedFile, toFileKey } from "../file"

describe("toFileKey", () => {
  it.each([
    ["1-main.xml", "1-main.xml"],
    ["1-100%25.xml", "1-100%25.xml"],
    ["1-%D1%84%201.xml.gz", "1-ф 1.xml.gz"],
    ["1-100%.xml.gz", "1-100%.xml.gz"],
  ])("reads the stored key %s as %s", (stored, key) => {
    expect(toFileKey(stored)).toBe(key)
  })
})

describe("servedFile", () => {
  const registration = makeRegistration()

  it("takes the extension and the type from the format", () => {
    expect(servedFile(makeFeed({ file_key: "1.jsonl" }), registration)).toEqual({
      key: "1.jsonl",
      gzipped: false,
      name: "main.jsonl",
      mimeType: "application/x-ndjson",
    })
  })

  it("serves XML when no format is connected", () => {
    expect(servedFile(makeFeed({ file_key: "1.xml" }), undefined)).toMatchObject({
      gzipped: false,
      name: "main.xml",
      mimeType: "application/xml",
    })
  })

  it("unpacks a file of feed-yandex 0.4.0", () => {
    expect(servedFile(makeFeed({ file_key: "1.xml.gz" }), registration)).toMatchObject({
      gzipped: true,
      name: "main.xml",
    })
  })

  it("leaves the file of a format that is gzipped itself packed", () => {
    const gzip = {
      ...registration,
      provider: { descriptor: { file: { extension: "csv.gz", mimeType: "application/gzip" } } },
    } as any
    expect(servedFile(makeFeed({ file_key: "1.csv.gz" }), gzip)).toMatchObject({
      gzipped: false,
      name: "main.csv.gz",
      mimeType: "application/gzip",
    })
  })

  it.each([{ file_key: null }, { file_key: "1.xml", file_name: null }])(
    "has nothing to serve for %j",
    (overrides) => {
      expect(servedFile(makeFeed(overrides), registration)).toBeNull()
      expect(publicFeedPath(makeFeed(overrides), registration)).toBeNull()
    }
  )
})
