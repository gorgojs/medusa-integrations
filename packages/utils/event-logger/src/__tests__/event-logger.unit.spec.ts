import { afterEach, describe, expect, it, jest } from "@jest/globals"
import { defineEvents } from "../catalog"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { getEventLogger } from "../event-logger"
import { packageInfo } from "../package-info"
import { formatEventSource, isEventSource } from "../source"
import type { LogEventInput } from "../types"

const REGISTRY = Symbol.for("gorgo.event-log")

function makeContainer(opts?: { journal?: "container" | "global" | "none"; emitThrows?: boolean }) {
  const logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }
  const emit = jest.fn((_e: LogEventInput) => {
    if (opts?.emitThrows) throw new Error("broken")
    return "01JBX0000000000000000000ZZ"
  })
  const registerCatalog = jest.fn()
  const where = opts?.journal ?? "container"
  if (where === "global") (globalThis as Record<symbol, unknown>)[REGISTRY] = { version: 1, emit, registerCatalog }
  const container = {
    resolve: (key: string) => {
      if (key === "logger") return logger
      if (key === "gorgoEventLog" && where === "container") return { emit, registerCatalog }
      return undefined
    },
  }
  const sent = () => emit.mock.calls.map(([e]) => e)
  return { container, logger, emit, registerCatalog, sent }
}

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[REGISTRY]
})

describe("getEventLogger", () => {
  it("writes unnamed info to stdout only", async () => {
    const { container, logger, emit } = makeContainer()
    const log = getEventLogger(container, { integration: "1c", prefix: "[1C Integration]" })
    await log.info("progress catalog 10%")
    expect(logger.info).toHaveBeenCalledWith("[1C Integration] progress catalog 10%")
    expect(emit).not.toHaveBeenCalled()
  })

  it("hands debug to the journal, which decides whether to keep it", async () => {
    const { container, logger, sent } = makeContainer()
    await getEventLogger(container, { integration: "1c" }).debug("parsing", { attributes: { file: "import.xml" } })
    expect(logger.debug).toHaveBeenCalledWith("[integration:1c] parsing")
    expect(sent()).toEqual([expect.objectContaining({ level: "debug", name: "log.written", attributes: { file: "import.xml" } })])
  })

  it("writes named events, warn and error to the journal with the source", async () => {
    const { container, logger, sent } = makeContainer()
    const log = getEventLogger(container, { integration: "1c", instanceId: "main" })
    await log.info("catalog imported", { event: "exchange.catalog.imported", attributes: { created: 2 } })
    await log.warn("careful")
    await log.error("broken")
    expect(logger.warn).toHaveBeenCalledWith("[integration:1c] careful")
    expect(sent().map((e) => [e.level, e.name, e.source, e.instanceId])).toEqual([
      ["info", "exchange.catalog.imported", "integration:1c", "main"],
      ["warn", "log.written", "integration:1c", "main"],
      ["error", "log.written", "integration:1c", "main"],
    ])
  })

  it("builds the source from its parts", async () => {
    const { container, sent } = makeContainer()
    await getEventLogger(container, { plugin: "@gorgo/medusa-feed-yandex" }).event("feed.export.failed")
    await getEventLogger(container, { app: true }).event("crm.order.sent")
    await getEventLogger(container, { app: "crm" }).event("crm.order.sent")
    expect(sent().map((e) => e.source)).toEqual(["plugin:@gorgo/medusa-feed-yandex", "app", "app:crm"])
  })

  it("writes a source it cannot build as app and says so once", async () => {
    const { container, logger, sent } = makeContainer()
    await getEventLogger(container, { plugin: "Not A Package" }).warn("one")
    await getEventLogger(container, { plugin: "Not A Package" }).warn("two")
    expect(sent().map((e) => e.source)).toEqual(["app", "app"])
    expect(logger.warn.mock.calls.filter(([m]) => String(m).includes("is not a source"))).toHaveLength(1)
  })

  it("registers the catalog and the label of its source", () => {
    const { container, registerCatalog } = makeContainer()
    const events = defineEvents({ "feed.export.failed": { level: "error" } })
    getEventLogger(container, { plugin: "@gorgo/medusa-feed-yandex", label: "Yandex Feed", events })
    expect(registerCatalog).toHaveBeenCalledWith("plugin:@gorgo/medusa-feed-yandex", events, { label: "Yandex Feed" })
  })

  it("hands the journal the translations and the package of its source", () => {
    const { container, registerCatalog } = makeContainer()
    const events = defineEvents({ "payment.captured": { label: "tkassa.journal.captured" } })
    const translations = { en: { tkassa: { journal: { captured: "Captured" } } }, ru: { tkassa: { journal: { captured: "Списан" } } } }
    const pkg = { name: "@gorgo-store/medusa-payment-tkassa", version: "1.2.3" }
    getEventLogger(container, { plugin: pkg.name, label: "T-Kassa", events, translations, package: pkg })
    expect(registerCatalog).toHaveBeenCalledWith(`plugin:${pkg.name}`, events, { label: "T-Kassa", translations, package: pkg })
  })

  it("passes no meta when the source has none", () => {
    const { container, registerCatalog } = makeContainer()
    const events = defineEvents({ "feed.exported": {} })
    getEventLogger(container, { plugin: "@gorgo/medusa-feed-yandex", events })
    expect(registerCatalog).toHaveBeenCalledWith("plugin:@gorgo/medusa-feed-yandex", events, undefined)
  })

  it("adds the attributes of `with` to every event, and a call's own attributes win", async () => {
    const { container, sent } = makeContainer()
    const log = getEventLogger(container, { integration: "1c" }).with({ mode: "import", step: "a" })
    await log.event("exchange.step_failed", { step: "b" })
    await log.warn("careful")
    expect(sent().map((e) => e.attributes)).toEqual([
      { mode: "import", step: "b" },
      { mode: "import", step: "a" },
    ])
  })

  it("shares the run with the writers `with` made", async () => {
    const { container, sent } = makeContainer()
    const log = getEventLogger(container, { integration: "1c" })
    const run = await log.startRun("exchange")
    await log.with({ mode: "file" }).event("exchange.file.received")
    await log.with({ mode: "import" }).finishRun("succeeded")
    expect(sent().map((e) => e.runId)).toEqual([run.id, run.id, run.id])
    expect(log.currentRun).toBeNull()
  })

  it("finds the journal the plugin published for the process when the container cannot see it", async () => {
    const { container, sent } = makeContainer({ journal: "global" })
    await getEventLogger(container, { integration: "1c" }).event("exchange.started")
    expect(sent().map((e) => e.name)).toEqual(["exchange.started"])
  })

  it("ties a run's events together and closes it with status and duration", async () => {
    const { container, sent } = makeContainer()
    const log = getEventLogger(container, { integration: "1c" })
    const run = await log.startRun("exchange", { type: "catalog" })
    await log.event("exchange.catalog.imported", { created: 1 })
    await log.finishRun("partial", { problems: 1 })
    const events = sent()
    expect(run.id).toMatch(/^run_[0-9A-HJKMNP-TV-Z]{26}$/)
    expect(events.map((e) => [e.name, e.runId, e.status ?? null, e.level])).toEqual([
      ["exchange.started", run.id, null, "info"],
      ["exchange.catalog.imported", run.id, null, "info"],
      ["exchange.finished", run.id, "partial", "warn"],
    ])
    expect(typeof events[2].durationMs).toBe("number")
    expect(log.currentRun).toBeNull()
  })

  it("continues a run started in an earlier request and counts its problems on the object kept", async () => {
    const { container, sent } = makeContainer()
    const started = await getEventLogger(container, { integration: "1c" }).startRun("exchange")
    started.startedAt = new Date(Date.now() - 5000)
    await getEventLogger(container, { integration: "1c", run: started }).warn("odd file")
    expect(started.problems).toBe(1)
    await getEventLogger(container, { integration: "1c", run: started }).finishRun()
    const finished = sent()[2]
    expect(finished).toMatchObject({ name: "exchange.finished", runId: started.id, status: "partial", level: "warn" })
    expect(finished.attributes).toMatchObject({ problems: 1 })
    expect(finished.durationMs).toBeGreaterThanOrEqual(5000)
  })

  it("closes a run without problems as succeeded and lets the caller's status win", async () => {
    const { container, sent } = makeContainer()
    const log = getEventLogger(container, { integration: "1c" })
    await log.startRun("sync")
    await log.debug("detail")
    await log.finishRun()
    await log.startRun("sync")
    await log.error("broke")
    await log.finishRun("failed")
    expect(sent().filter((e) => e.status).map((e) => [e.status, e.attributes?.problems])).toEqual([
      ["succeeded", 0],
      ["failed", 1],
    ])
  })

  it("groups the work of one call and closes the group by its outcome", async () => {
    const { container, sent } = makeContainer()
    const log = getEventLogger(container, { plugin: "@acme/fulfillment" })
    const id = await log.group("shipment.create", async (l) => {
      await l.warn("no phone, sent without it")
      return "ship_1"
    }, { order_id: "order_1" })
    await expect(log.group("shipment.create", async () => {
      throw new Error("carrier down")
    })).rejects.toThrow("carrier down")
    expect(id).toBe("ship_1")
    const events = sent()
    expect(events.map((e) => [e.name, e.status ?? null])).toEqual([
      ["shipment.create.started", null],
      ["log.written", null],
      ["shipment.create.finished", "partial"],
      ["shipment.create.started", null],
      ["shipment.create.finished", "failed"],
    ])
    expect(events[0].attributes).toEqual({ order_id: "order_1" })
    expect(events[4].attributes).toMatchObject({ error: "carrier down" })
    expect(events[1].runId).toBe(events[0].runId)
    expect(events[3].runId).not.toBe(events[0].runId)
    expect(log.currentRun).toBeNull()
  })

  it("writes stdout only through `stdout`", async () => {
    const { container, logger, sent } = makeContainer()
    const log = getEventLogger(container, { integration: "1c", prefix: "[1C]" })
    log.stdout.warn("already an event")
    expect(logger.warn).toHaveBeenCalledWith("[1C] already an event")
    expect(sent()).toEqual([])
  })

  it("never throws when the journal breaks", async () => {
    const { container, logger } = makeContainer({ emitThrows: true })
    const log = getEventLogger(container, { integration: "1c" })
    await expect(log.error("still logged")).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledWith("[integration:1c] still logged")
  })

  it("works without the journal: stdout only and one hint how to turn it on", async () => {
    const { container, logger } = makeContainer({ journal: "none" })
    const log = getEventLogger(container, { integration: "1c" })
    await log.warn("one")
    await log.warn("two")
    expect(logger.warn).toHaveBeenCalledTimes(2)
    expect(logger.info.mock.calls.filter(([m]) => String(m).includes("@gorgo/medusa-event-log"))).toHaveLength(1)
  })

  it("types event names and attributes by the catalog", async () => {
    const { container } = makeContainer()
    const events = defineEvents({ "exchange.finished": { attributes: { problems: { type: "count", facet: true } } } })
    const log = getEventLogger(container, { integration: "1c", events })
    await log.event("exchange.finished", { problems: 1 })
    // @ts-expect-error: no such event in the catalog
    await log.event("exchange.finishd", {})
    // @ts-expect-error: a count is a number
    await log.event("exchange.finished", { problems: "1" })
  })
})

describe("sources", () => {
  it("formats and recognises the four kinds", () => {
    expect(formatEventSource({ integration: "1c" })).toBe("integration:1c")
    expect(formatEventSource({ plugin: "medusa-plugin-acme" })).toBe("plugin:medusa-plugin-acme")
    expect(formatEventSource({ app: "Bad Area" })).toBeUndefined()
    expect(formatEventSource({ integration: "" })).toBeUndefined()
    for (const source of ["integration:1c", "plugin:@acme/medusa-crm", "app", "app:crm", "medusa"]) {
      expect(isEventSource(source)).toBe(true)
    }
    for (const source of ["integration:", "plugin:Acme", "crm", "app:", "medusa:x"]) {
      expect(isEventSource(source)).toBe(false)
    }
  })
})

describe("getEventLogger in a provider", () => {
  it("takes the cradle a payment provider gets and finds the journal published after it was built", async () => {
    const logger = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }
    const cradle = new Proxy({ logger } as Record<string, unknown>, {
      get(target, key) {
        if (!(key in target)) throw new Error(`Could not resolve '${String(key)}'`)
        return target[key as string]
      },
    })
    const log = getEventLogger(cradle, { integration: "yookassa", events: defineEvents({ "payment.created": {} }) })
    await log.warn("before the journal")
    expect(logger.warn).toHaveBeenCalledWith("[integration:yookassa] before the journal")

    const emit = jest.fn((_e: LogEventInput) => "id")
    const registerCatalog = jest.fn()
    ;(globalThis as Record<symbol, unknown>)[REGISTRY] = { emit, registerCatalog }
    await log.event("payment.created")
    expect(emit.mock.calls.map(([e]) => e.name)).toEqual(["payment.created"])
    expect(registerCatalog).toHaveBeenCalledTimes(1)
    await log.event("payment.created")
    expect(registerCatalog).toHaveBeenCalledTimes(1)
  })
})

describe("packageInfo", () => {
  it("finds the nearest package.json with a name and a version above the directory", () => {
    const root = mkdtempSync(join(tmpdir(), "event-logger-"))
    writeFileSync(join(root, "package.json"), JSON.stringify({ name: "@gorgo/x", version: "0.1.0" }))
    // A package.json without a version, as `dist` folders sometimes have, is skipped.
    mkdirSync(join(root, "dist", "lib"), { recursive: true })
    writeFileSync(join(root, "dist", "package.json"), JSON.stringify({ type: "commonjs" }))
    expect(packageInfo(join(root, "dist", "lib"))).toEqual({ name: "@gorgo/x", version: "0.1.0" })
  })

  it("returns undefined where there is none, and on a broken file", () => {
    const root = mkdtempSync(join(tmpdir(), "event-logger-"))
    writeFileSync(join(root, "package.json"), "{ not json")
    expect(packageInfo(root)).toBeUndefined()
  })
})
