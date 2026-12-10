import {
  finishExchangeRun,
  markExchangeDirection,
  onecLog,
  startExchangeRun,
  bindExchangeRun,
} from "../exchange-run"
import { onecTranslations } from "../journal-events"

/** A request scope: `register`/`resolve` as awilix does it, with the journal and a quiet logger. */
function makeScope(emit: jest.Mock) {
  const values: Record<string, unknown> = {
    logger: { debug() {}, info() {}, warn() {}, error() {} },
    gorgoEventLog: { emit, registerCatalog: jest.fn() },
  }
  return {
    register: (key: string, resolver: any) => {
      values[key] = resolver.resolve ? resolver.resolve() : resolver
    },
    resolve: (key: string) => values[key],
  } as any
}

describe("1C exchange as a journal run", () => {
  it("ties the requests of one exchange to one run and closes it as partial after a warning", async () => {
    const emit = jest.fn()
    const init = makeScope(emit)
    const run = await startExchangeRun(init, "sess_1", "catalog")

    // A later request of the same session has a scope of its own.
    const importScope = makeScope(emit)
    bindExchangeRun(importScope, "sess_1")
    markExchangeDirection("sess_1", "import")
    await onecLog(importScope, "import").event("exchange.catalog.imported", { created: 2, updated: 1, skipped: 0 })
    await onecLog(importScope, "import").warn("No import or offer files found")
    await finishExchangeRun(importScope, "sess_1")

    const events = emit.mock.calls.map(([e]) => e)
    expect(events.map((e) => e.name)).toEqual([
      "exchange.started",
      "exchange.catalog.imported",
      "log.written",
      "exchange.finished",
    ])
    expect(new Set(events.map((e) => e.runId))).toEqual(new Set([run.id]))
    expect(events[0]).toEqual(expect.objectContaining({ source: "integration:1c-catalog", attributes: { type: "catalog", mode: "init" } }))
    expect(events[1].attributes).toEqual(expect.objectContaining({ mode: "import", created: 2 }))
    expect(events[3]).toEqual(
      expect.objectContaining({
        status: "partial",
        attributes: expect.objectContaining({ type: "catalog", directions: ["import"], problems: 1 }),
      })
    )
  })

  it("closes an exchange left open as interrupted when 1C starts a new one", async () => {
    const emit = jest.fn()
    await startExchangeRun(makeScope(emit), "sess_2", "catalog")
    await startExchangeRun(makeScope(emit), "sess_2", "catalog")

    const events = emit.mock.calls.map(([e]) => e)
    expect(events.map((e) => [e.name, e.status])).toEqual([
      ["exchange.started", null],
      ["exchange.finished", "failed"],
      ["exchange.started", null],
    ])
    expect(events[1].attributes).toEqual(expect.objectContaining({ reason: "interrupted" }))
    expect(events[2].runId).not.toEqual(events[0].runId)
  })

  it("has every catalog text in both languages", () => {
    const keys = (o: any, p = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]))
    expect(keys(onecTranslations.ru).sort()).toEqual(keys(onecTranslations.en).sort())
  })
})
