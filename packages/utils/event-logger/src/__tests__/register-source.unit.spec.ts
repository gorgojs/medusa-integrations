import { afterEach, describe, expect, it, jest } from "@jest/globals"
import { defineEvents } from "../catalog"
import { findJournal, getEventLogger } from "../event-logger"
import { registerEventSource, takePendingEventSources } from "../register-source"

const REGISTRY = Symbol.for("gorgo.event-log")
const events = defineEvents({ "payment.authorized": { level: "info" } })
const translations = { en: { tkassa: { journal: {} } } }
const pkg = { name: "@gorgo-store/sandbox-medusa-payment", version: "1.2.3" }

function publishJournal() {
  const journal = { version: 1, emit: jest.fn(() => "id"), registerCatalog: jest.fn() }
  for (const pending of takePendingEventSources()) journal.registerCatalog(pending.source, pending.catalog, pending.meta)
  ;(globalThis as Record<symbol, unknown>)[REGISTRY] = journal
  return journal
}

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[REGISTRY]
})

describe("registerEventSource", () => {
  it("waits for a journal that has not started, and hands the source over when it does", () => {
    registerEventSource({ plugin: pkg.name, label: "T-Kassa", events, translations, package: pkg })
    // What waits is not a journal: writers keep to stdout until the real one is published.
    expect(findJournal({})).toBeUndefined()

    const journal = publishJournal()
    expect(journal.registerCatalog).toHaveBeenCalledTimes(1)
    expect(journal.registerCatalog).toHaveBeenCalledWith(`plugin:${pkg.name}`, events, {
      label: "T-Kassa",
      translations,
      package: pkg,
    })
    expect(takePendingEventSources()).toEqual([])
  })

  it("keeps the latest registration of a source", () => {
    registerEventSource({ integration: "1c", events })
    registerEventSource({ integration: "1c", events, translations })
    registerEventSource({ app: "crm" })
    const pending = takePendingEventSources()
    expect(pending.map((p) => p.source).sort()).toEqual(["app:crm", "integration:1c"])
    expect(pending.find((p) => p.source === "integration:1c")?.meta).toEqual({ translations })
  })

  it("goes straight to a journal that has started", () => {
    const journal = publishJournal()
    registerEventSource({ integration: "1c", events, translations })
    expect(journal.registerCatalog).toHaveBeenCalledWith("integration:1c", events, { translations })
    expect(takePendingEventSources()).toEqual([])
  })

  it("writes a malformed source as app with the writer's warning, and never throws", () => {
    const logger = { warn: jest.fn() }
    registerEventSource({ integration: "bad id!", events, logger })
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('is not a source the journal knows'))
    expect(takePendingEventSources().map((p) => p.source)).toEqual(["app"])

    const broken = { version: 1, emit: () => "id", registerCatalog: () => { throw new Error("broken") } }
    ;(globalThis as Record<symbol, unknown>)[REGISTRY] = broken
    expect(() => registerEventSource({ integration: "1c", events })).not.toThrow()
  })

  it("leaves a writer made before the journal working once it starts", async () => {
    registerEventSource({ integration: "1c", events })
    const log = getEventLogger({}, { integration: "1c" })
    const journal = publishJournal()
    await log.warn("careful")
    expect(journal.emit).toHaveBeenCalledWith(expect.objectContaining({ source: "integration:1c", level: "warn" }))
  })
})
