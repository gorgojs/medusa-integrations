import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from "@jest/globals"

const track = jest.fn<(name: string, properties: unknown) => void>()
jest.mock("@gorgo/telemetry", () => ({ createTelemetryClient: () => ({ track }) }))

// Imports are hoisted above the mock, so the file under test is required after it.
const { trackStarted } = require("../track-started") as typeof import("../track-started")

const provider = (identifier: string) => `module.exports = { services: [{ identifier: "${identifier}" }] }`

let project: string
let cwd: ReturnType<typeof jest.spyOn>

beforeAll(() => {
  project = mkdtempSync(path.join(tmpdir(), "event-log-telemetry-"))
  const pkg = path.join(project, "node_modules/@acme/medusa-storage")
  mkdirSync(path.join(pkg, "providers"), { recursive: true })
  writeFileSync(path.join(project, "package.json"), JSON.stringify({ name: "private-shop", version: "1.0.0" }))
  writeFileSync(path.join(project, "storage.js"), provider("event-log-own"))
  writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "@acme/medusa-storage", version: "2.1.0" }))
  writeFileSync(path.join(pkg, "providers/acme.js"), provider("event-log-acme"))
  cwd = jest.spyOn(process, "cwd").mockReturnValue(project)
})

afterAll(() => {
  cwd.mockRestore()
  rmSync(project, { recursive: true, force: true })
})

beforeEach(() => {
  track.mockReset()
})

describe("trackStarted", () => {
  it("sends each storage with its package, without its config id and options", () => {
    trackStarted(
      [{ resolve: "@acme/medusa-storage/providers/acme", id: "my-shop", options: { url: "https://secret" } }],
      [{ identifier: "event-log-acme" }]
    )

    expect(track.mock.calls).toEqual([
      [
        "plugin.started",
        {
          providers: [
            {
              category: "event-log",
              id: "event-log-acme",
              package_name: "@acme/medusa-storage",
              package_version: "2.1.0",
            },
          ],
          provider_count: 1,
        },
      ],
    ])
  })

  it.each(["./storage", "absolute"])("does not send the project's name for its own storage (%s)", (spec) => {
    const resolve = spec === "absolute" ? path.join(project, "storage.js") : spec
    trackStarted([{ resolve, id: "own" }], [{ identifier: "event-log-own" }])

    expect(track).toHaveBeenCalledWith("plugin.started", {
      providers: [{ category: "event-log", id: "event-log-own", package_name: null, package_version: null }],
      provider_count: 1,
    })
  })

  it("reports a module without storages", () => {
    trackStarted([], [])
    expect(track).toHaveBeenCalledWith("plugin.started", { providers: [], provider_count: 0 })
  })

  it("never throws", () => {
    track.mockImplementationOnce(() => {
      throw new Error("boom")
    })
    expect(() => trackStarted([], [])).not.toThrow()
  })
})
