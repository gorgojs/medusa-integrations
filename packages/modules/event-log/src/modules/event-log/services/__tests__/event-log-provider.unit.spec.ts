import { afterEach, describe, expect, it, jest } from "@jest/globals"
import { AbstractEventLogProvider, EventLogExportRejected } from "../../utils"
import { getEventLogger, registerEventSource, takePendingEventSources } from "@gorgo/event-logger"
import EventLogProviderService, { MAX_LISTENERS, NOT_CONFIGURED_HINT, type EventLogStorage } from "../event-log-provider"
import { defineEvents } from "../../../../lib/journal/event-catalog"
import { isUlid, ulid, ulidTime } from "../../../../lib/ulid"
import { checkDefaults, checkLevels, subscribeStorages } from "../../loaders"
import { LocalEventLogProvider } from "../../../../providers/event-log-local/service"
import { GORGO_EVENT_LOG_REGISTRY, type EventLogSourceInfo, type LogRecord } from "../../../../types"
import { canonicalJson, sourceHash } from "../../../../lib/journal/source-hash"

class Recording extends AbstractEventLogProvider {
  static identifier = "event-log-recording"
  batches: LogRecord[][] = []
  failWith: Error | undefined
  async export(records: LogRecord[]) {
    if (this.failWith) throw this.failWith
    this.batches.push(records)
  }
}

const storage = (id: string, provider: AbstractEventLogProvider, isDefault = false): EventLogStorage => ({
  id,
  provider,
  identifier: (provider.constructor as typeof AbstractEventLogProvider).identifier,
  isDefault,
})

const logger = () => ({ warn: jest.fn<(m: string) => void>(), info: jest.fn<(m: string) => void>() })

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[GORGO_EVENT_LOG_REGISTRY]
})

describe("ulid", () => {
  it("encodes the time and sorts in the order of calls", () => {
    const now = Date.UTC(2026, 10, 4, 10, 0, 0)
    const ids = [ulid(now), ulid(now), ulid(now + 1)]
    expect(ids.every(isUlid)).toBe(true)
    expect([...ids].sort()).toEqual(ids)
    expect(ulidTime(ids[0])).toBe(now)
    expect(ulidTime("not-an-id")).toBeUndefined()
  })
})

describe("EventLogProviderService", () => {
  it("masks, stamps and sends every event to every storage, each on its own", async () => {
    const a = new Recording({})
    const b = new Recording({})
    b.failWith = new Error("down")
    const hub = new EventLogProviderService([storage("a", a), storage("b", b)], logger(), { maxRetries: 0 })

    const id = hub.emit({
      name: "sync.finished",
      source: "plugin:@acme/medusa-acme",
      level: "warn",
      attributes: { created: 3, api_key: "secret", nested: { password: "x" } },
    })
    await hub.flush()

    expect(isUlid(id!)).toBe(true)
    expect(a.batches).toHaveLength(1)
    expect(a.batches[0][0]).toMatchObject({
      id,
      level: "warn",
      name: "sync.finished",
      message: "sync.finished",
      attributes: { created: 3, api_key: "[redacted]", nested: { password: "[redacted]" } },
    })
    const states = Object.fromEntries(hub.listStorages().map((s) => [s.id, s]))
    expect(states.a).toMatchObject({ sent: 1, queued: 0, last_error: null })
    expect(states.a.last_success_at).not.toBeNull()
    expect(states.b.last_error?.message).toBe("down")
  })

  it("drops a batch the storage rejects instead of retrying it", async () => {
    const a = new Recording({})
    a.failWith = new EventLogExportRejected("HTTP 401")
    const log = logger()
    const hub = new EventLogProviderService([storage("a", a)], log)
    hub.emit({ name: "sync.started", source: "app" })
    await hub.flush()
    expect(hub.listStorages()[0]).toMatchObject({ queued: 0, dropped: 1, sent: 0 })
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining("HTTP 401"))
  })

  it("never throws, and refuses events without a name or source", () => {
    const hub = new EventLogProviderService([], logger())
    expect(hub.emit(undefined as never)).toBeUndefined()
    expect(hub.emit({ name: "", source: "app" })).toBeUndefined()
  })

  it("without storages only counts and prints one hint", () => {
    const log = logger()
    const hub = new EventLogProviderService([], log)
    hub.emit({ name: "a.b", source: "app" })
    hub.emit({ name: "a.c", source: "app" })
    expect(hub.unstored).toBe(2)
    expect(log.info).toHaveBeenCalledTimes(1)
    expect(log.info).toHaveBeenCalledWith(NOT_CONFIGURED_HINT)
  })

  it("leaves a disabled storage out of the writes but lists it with the reason", async () => {
    class Off extends Recording {
      enabled() {
        return { ok: false, detail: "no key" }
      }
    }
    const off = new Off({})
    const hub = new EventLogProviderService([storage("off", off)], logger())
    hub.emit({ name: "a.b", source: "app" })
    await hub.flush()
    expect(off.batches).toHaveLength(0)
    expect(hub.listStorages()[0]).toMatchObject({ enabled: false, detail: "no key" })
  })

  it("reads from the default storage and tests a storage directly", async () => {
    const local = new LocalEventLogProvider({}, {})
    const hub = new EventLogProviderService([storage("local", local)], logger())
    hub.emit({ name: "a.b", source: "app", message: "hello" })
    await hub.flush()
    expect((await hub.query({ limit: 10 })).events.map((e) => e.message)).toEqual(["hello"])
    const check = await hub.testStorage("local")
    expect(check).toMatchObject({ ok: true })
    expect(check.steps.map((s) => [s.step, s.state])).toEqual([
      ["reachable", "ok"],
      ["written", "ok"],
      ["found", "ok"],
    ])
    expect(await hub.testStorage("nope")).toMatchObject({ ok: false })
  })

  it("checks a storage step by step and skips what follows a failed step", async () => {
    class Down extends Recording {
      async check() {
        return { ok: false, detail: "ECONNREFUSED localhost:9428" }
      }
    }
    const down = await new EventLogProviderService([storage("vl", new Down({}))], logger()).testStorage("vl")
    expect(down).toMatchObject({ ok: false, detail: "ECONNREFUSED localhost:9428" })
    expect(down.steps.map((s) => [s.step, s.state])).toEqual([
      ["reachable", "failed"],
      ["written", "skipped"],
      ["found", "skipped"],
    ])

    // Writes and never finds: the storage takes the event but Admin would not see it.
    class Blind extends Recording {
      async query() {
        return { events: [] }
      }
      async get() {
        return null
      }
    }
    const blind = await new EventLogProviderService([storage("b", new Blind({}))], logger()).testStorage("b", {
      findTimeoutMs: 50,
      pollMs: 10,
    })
    expect(blind.ok).toBe(false)
    expect(blind.event_id).toBeDefined()
    expect(blind.steps.map((s) => [s.step, s.state])).toEqual([
      ["reachable", "ok"],
      ["written", "ok"],
      ["found", "failed"],
    ])

    // Found on a later try: the time until it was searchable is reported.
    class Slow extends Recording {
      tries = 0
      async get(id: string) {
        this.tries += 1
        return this.tries < 3 ? null : ({ id } as never)
      }
    }
    const slow = await new EventLogProviderService([storage("s", new Slow({}))], logger()).testStorage("s", { pollMs: 10 })
    expect(slow.ok).toBe(true)
    expect(slow.steps[2]).toMatchObject({ step: "found", state: "ok" })
  })

  it("hands listeners each masked event before any storage has it, and survives a failing one", () => {
    const store = new Recording({})
    const hub = new EventLogProviderService([storage("a", store)], logger())
    const seen: LogRecord[] = []
    hub.subscribe(() => {
      throw new Error("broken listener")
    })
    const unsubscribe = hub.subscribe((record) => seen.push(record))!

    const id = hub.emit({ name: "sync.finished", source: "app", attributes: { api_key: "secret" } })
    expect(seen.map((r) => r.id)).toEqual([id])
    expect(seen[0].attributes.api_key).toBe("[redacted]")
    expect(store.batches).toEqual([])

    unsubscribe()
    hub.emit({ name: "sync.finished", source: "app" })
    expect(seen).toHaveLength(1)
  })

  it("hands the test event to listeners with the one storage it went to", async () => {
    const hub = new EventLogProviderService([storage("a", new Recording({})), storage("b", new Recording({}))], logger())
    const seen: [string, string | undefined][] = []
    hub.subscribe((record, storageId) => seen.push([record.name, storageId]))
    const result = await hub.testStorage("b")
    expect(result.ok).toBe(true)
    expect(seen).toEqual([["event_log.test_sent", "b"]])
  })

  it("refuses listeners past the limit", () => {
    const hub = new EventLogProviderService([storage("a", new Recording({}))], logger())
    for (let i = 0; i < MAX_LISTENERS; i++) expect(hub.subscribe(() => {})).toBeDefined()
    expect(hub.subscribe(() => {})).toBeUndefined()
  })

  it("ignores an invalid catalog instead of failing the writer", () => {
    const log = logger()
    const hub = new EventLogProviderService([], log)
    hub.registerCatalog("app", { BadName: {} })
    expect(hub.listCatalogs()).toEqual({})
    expect(log.warn).toHaveBeenCalled()
  })
})

describe("checkDefaults", () => {
  const local = () => new LocalEventLogProvider({}, {})
  const writeOnly = () => new Recording({})
  const check = (storages: EventLogStorage[]) =>
    checkDefaults(storages.map((s) => ({ ...s, readable: typeof s.provider.query === "function" })))

  it("takes a single readable storage as the default", () => {
    expect(() => check([storage("a", local()), storage("w", writeOnly())])).not.toThrow()
  })

  it("needs exactly one is_default among several readable storages", () => {
    expect(() => check([storage("a", local()), storage("b", local())])).toThrow(/is_default/)
    expect(() => check([storage("a", local(), true), storage("b", local(), true)])).toThrow(/is_default/)
    expect(() => check([storage("a", local(), true), storage("b", local())])).not.toThrow()
  })

  it("refuses is_default on a storage that cannot be read", () => {
    expect(() => check([storage("w", writeOnly(), true)])).toThrow(/cannot be read/)
  })
})

describe("getEventLogger with the journal", () => {
  const container = (entries: Record<string, unknown> = {}) => ({
    resolve: (key: string) => entries[key],
  })

  it("writes stdout always, and the journal for named events, warn and error only", async () => {
    const stdout = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }
    const hub = new EventLogProviderService([], logger())
    const toRecord = jest.spyOn(hub, "toRecord")
    const log = getEventLogger(container({ logger: stdout, gorgoEventLog: hub }), { app: true, prefix: "[app]" })

    await log.info("progress 10%")
    await log.debug("details")
    await log.warn("slow")
    await log.event("sync.batch.imported", { created: 1 })

    expect(stdout.info).toHaveBeenCalledWith("[app] progress 10%")
    expect(stdout.debug).toHaveBeenCalledWith("[app] details")
    // `debug` reaches the journal and is dropped there before it costs anything.
    expect(toRecord.mock.calls.map(([e]) => e.name)).toEqual(["log.written", "sync.batch.imported"])
  })

  it("keeps debug of the sources medusa-config.ts turned it on for", async () => {
    const hub = new EventLogProviderService([], logger(), {}, checkLevels({ levels: { "integration:1c": "debug" } }))
    const toRecord = jest.spyOn(hub, "toRecord")
    await getEventLogger(container({ gorgoEventLog: hub }), { integration: "1c" }).debug("raw answer")
    await getEventLogger(container({ gorgoEventLog: hub }), { app: true }).debug("noise")
    expect(toRecord.mock.calls.map(([e]) => [e.source, e.level])).toEqual([["integration:1c", "debug"]])
  })

  it("drops what is below the module's level", () => {
    const hub = new EventLogProviderService([], logger(), {}, { level: "warn", levels: { "integration:1c": "info" } })
    expect(hub.keeps("app", "info")).toBe(false)
    expect(hub.keeps("app", "warn")).toBe(true)
    expect(hub.keeps("integration:1c", "info")).toBe(true)
    expect(hub.keeps("integration:1c", "debug")).toBe(false)
  })

  it("refuses a level it does not know at start", () => {
    expect(() => checkLevels({ level: "verbose" as any })).toThrow(/level is "verbose"/)
    expect(() => checkLevels({ levels: { app: "trace" as any } })).toThrow(/levels\["app"\]/)
    expect(checkLevels(undefined)).toEqual({ level: undefined, levels: {} })
  })

  it("finds the journal published for the process when its container cannot see the module", async () => {
    const hub = new EventLogProviderService([], logger())
    hub.publish()
    const emit = jest.spyOn(hub, "emit")
    const log = getEventLogger(container(), { integration: "1c", instanceId: "main" })
    const run = await log.startRun("exchange", { type: "catalog" })
    await log.finishRun("succeeded")
    expect(emit.mock.calls.map(([e]) => [e.name, e.runId, e.status, e.instanceId])).toEqual([
      ["exchange.started", run.id, null, "main"],
      ["exchange.finished", run.id, "succeeded", "main"],
    ])
    expect(typeof emit.mock.calls[1][0].durationMs).toBe("number")
  })

  it("tells every listener each source it learns, the ones learned before it listened too", () => {
    const hub = new EventLogProviderService([], logger())
    const first = defineEvents({ "sync.finished": { label: "x" } })
    hub.registerCatalog("integration:1c", first)
    const told = jest.fn<(info: EventLogSourceInfo) => void>()
    const other = jest.fn<(info: EventLogSourceInfo) => void>()
    hub.onSource(told)
    hub.onSource(other)
    expect(told).toHaveBeenCalledWith({ source: "integration:1c", catalog: first, hash: sourceHash({ catalog: first }) })
    expect(other).toHaveBeenCalledTimes(1)

    hub.registerCatalog("integration:1c", first)
    expect(told).toHaveBeenCalledTimes(1)
    hub.registerCatalog("integration:1c", first, { label: "1C" })
    expect(told).toHaveBeenLastCalledWith(expect.objectContaining({ source: "integration:1c", catalog: first, label: "1C" }))
    expect(told).toHaveBeenCalledTimes(2)
    expect(other).toHaveBeenCalledTimes(2)
  })

  it("tells the listeners when the translations or the package change, not when the same content comes again", () => {
    const hub = new EventLogProviderService([], logger())
    const told = jest.fn<(info: EventLogSourceInfo) => void>()
    hub.onSource(told)
    const events = defineEvents({ "payment.captured": { label: "t.captured" } })
    const translations = { en: { t: { captured: "Captured" } } }
    const pkg = { name: "@acme/pay", version: "1.0.0" }
    hub.registerCatalog("plugin:@acme/pay", events, { translations, package: pkg })
    // A new writer of the same module: equal content in new objects.
    hub.registerCatalog("plugin:@acme/pay", defineEvents({ "payment.captured": { label: "t.captured" } }), {
      translations: { en: { t: { captured: "Captured" } } },
      package: { ...pkg },
    })
    expect(told).toHaveBeenCalledTimes(1)

    hub.registerCatalog("plugin:@acme/pay", events, { translations: { en: { t: { captured: "Charged" } } }, package: pkg })
    expect(told).toHaveBeenCalledTimes(2)
    expect(told.mock.calls[1][0].hash).not.toBe(told.mock.calls[0][0].hash)

    hub.registerCatalog("plugin:@acme/pay", events, { package: { ...pkg, version: "1.0.1" } })
    expect(told).toHaveBeenCalledTimes(3)
    // A writer without translations keeps the ones another writer gave.
    expect(told.mock.calls[2][0].translations).toEqual({ en: { t: { captured: "Charged" } } })
  })

  it("keeps the catalog when a writer of the source gives only its name", () => {
    const hub = new EventLogProviderService([], logger())
    const events = defineEvents({ "sync.finished": { label: "x" } })
    hub.registerCatalog("integration:1c", events)
    hub.registerCatalog("integration:1c", {}, { label: "1C" })
    expect(hub.listCatalogs()).toEqual({ "integration:1c": events })
  })

  it("hands the sources read from the database to storages but not to the module, and a writer's wins", () => {
    const hub = new EventLogProviderService([], logger())
    const module = jest.fn<(info: EventLogSourceInfo) => void>()
    const storage = jest.fn<(info: EventLogSourceInfo) => void>()
    hub.onSource(module, { stored: false })
    hub.onSource(storage)

    const written = defineEvents({ "exchange.started": {} })
    hub.registerCatalog("integration:1c", written)
    const stored = defineEvents({ "payment.captured": {} })
    hub.rememberStored([
      { source: "integration:1c", catalog: defineEvents({ "old.event": {} }), hash: "old" },
      { source: "plugin:@acme/pay", catalog: stored, label: "Acme Pay", hash: "" },
    ])

    expect(module.mock.calls.map(([i]) => i.source)).toEqual(["integration:1c"])
    expect(storage.mock.calls.map(([i]) => i.source)).toEqual(["integration:1c", "plugin:@acme/pay"])
    expect(storage.mock.calls[1][0].hash).toBe(sourceHash({ catalog: stored }))
    // Admin reads the table itself, which is newer than this copy from the start.
    expect(hub.listCatalogs()).toEqual({ "integration:1c": written })
    expect(hub.listLabels()).toEqual({})

    // The provider writes after the restart with what was kept: no one hears of it again.
    hub.registerCatalog("plugin:@acme/pay", defineEvents({ "payment.captured": {} }), { label: "Acme Pay" })
    expect(storage).toHaveBeenCalledTimes(2)
    expect(module).toHaveBeenCalledTimes(1)
    expect(hub.listLabels()).toEqual({ "plugin:@acme/pay": "Acme Pay" })

    // A listener that subscribes later gets the stored source only if it wants stored ones.
    const late = jest.fn<(info: EventLogSourceInfo) => void>()
    hub.rememberStored([{ source: "app:feed", catalog: {}, label: "Feed", hash: "" }])
    hub.onSource(late, { stored: false })
    expect(late.mock.calls.map(([i]) => i.source)).toEqual(["integration:1c", "plugin:@acme/pay"])
  })

  it("goes on when a listener throws", () => {
    const hub = new EventLogProviderService([], logger())
    const after = jest.fn()
    hub.onSource(() => {
      throw new Error("broken")
    })
    hub.onSource(after)
    expect(() => hub.registerCatalog("integration:1c", defineEvents({ "a.b": {} }))).not.toThrow()
    expect(after).toHaveBeenCalledTimes(1)
  })

  it("registers the catalog and the label for Admin", () => {
    const log = logger()
    const hub = new EventLogProviderService([], log)
    const events = defineEvents({ "sync.finished": { label: "x" } })
    getEventLogger(container({ gorgoEventLog: hub }), { plugin: "@acme/medusa-acme", label: "Acme", events })
    getEventLogger(container({ gorgoEventLog: hub }), { plugin: "@acme/medusa-acme", label: "Acme", events })
    expect(hub.listCatalogs()).toEqual({ "plugin:@acme/medusa-acme": events })
    expect(hub.listLabels()).toEqual({ "plugin:@acme/medusa-acme": "Acme" })
  })

  it("works without the journal: stdout only, one hint", async () => {
    const stdout = { info: jest.fn(), warn: jest.fn() }
    const log = getEventLogger(container({ logger: stdout }), { app: true })
    await log.warn("one")
    await log.warn("two")
    expect(stdout.warn).toHaveBeenCalledTimes(2)
    expect(stdout.info.mock.calls.filter(([m]) => String(m).includes("@gorgo/medusa-event-log"))).toHaveLength(1)
  })
})

describe("sourceHash", () => {
  it("does not depend on the order of keys and leaves the label and the package out", () => {
    const a = { catalog: { "b.c": { label: "x", level: "info" } }, translations: { ru: { x: "1" }, en: { x: "2" } } }
    const b = { translations: { en: { x: "2" }, ru: { x: "1" } }, catalog: { "b.c": { level: "info", label: "x" } } }
    expect(sourceHash(a as any)).toBe(sourceHash(b as any))
    expect(sourceHash(a as any)).toMatch(/^[0-9a-f]{64}$/)
    expect(sourceHash({ catalog: {} })).toBe(sourceHash({ catalog: {}, translations: {} }))
  })

  it("is fixed for a known input, so the cloud can check it the same way", () => {
    expect(canonicalJson({ b: [1, { d: 1, c: undefined }], a: "x" })).toBe('{"a":"x","b":[1,{"d":1}]}')
    expect(sourceHash({ catalog: { "a.b": { label: "x" } } as any, translations: { en: { x: "X" } } })).toBe(
      "996dc77a98ca2c202825ccc77465f61ed53aae573410509330b9caddeb54ad14"
    )
  })
})

describe("storages hearing of sources", () => {
  class Sending extends Recording {
    static identifier = "event-log-sending"
    heard: string[] = []
    onSource(info: EventLogSourceInfo) {
      this.heard.push(info.source)
    }
  }

  class Off extends Sending {
    static identifier = "event-log-off"
    enabled() {
      return { ok: false, detail: "no key" }
    }
  }

  it("subscribes the enabled storages that have onSource, and only them", () => {
    const sending = new Sending({})
    const off = new Off({})
    const plain = new Recording({})
    const hub = new EventLogProviderService([storage("a", sending), storage("b", off), storage("c", plain)], logger())
    hub.registerCatalog("integration:1c", defineEvents({ "a.b": {} }))
    subscribeStorages(hub)
    hub.rememberStored([{ source: "plugin:@acme/pay", catalog: {}, label: "Acme", hash: "" }])
    expect(sending.heard).toEqual(["integration:1c", "plugin:@acme/pay"])
    expect(off.heard).toEqual([])
  })
})

describe("sources registered before the journal", () => {
  it("are taken over on publish and reach the table and the storages", () => {
    const events = defineEvents({ "payment.authorized": {} })
    const translations = { en: { tkassa: {} } }
    const pkg = { name: "@gorgo-store/sandbox-medusa-payment", version: "1.0.0" }
    registerEventSource({ plugin: pkg.name, label: "T-Kassa", events, translations, package: pkg })
    registerEventSource({ integration: "1c", events })

    class Sending extends Recording {
      static identifier = "event-log-sending"
      heard: EventLogSourceInfo[] = []
      onSource(info: EventLogSourceInfo) {
        this.heard.push(info)
      }
    }
    const sending = new Sending({})
    const hub = new EventLogProviderService([storage("a", sending)], logger())
    const table: string[] = []
    hub.onSource((info) => void table.push(info.source), { stored: false })
    hub.publish()
    subscribeStorages(hub)

    expect(table.sort()).toEqual(["integration:1c", `plugin:${pkg.name}`])
    expect(sending.heard.find((s) => s.source === `plugin:${pkg.name}`)).toMatchObject({
      label: "T-Kassa",
      translations,
      package: pkg,
    })
    expect(hub.listCatalogs()).toHaveProperty("integration:1c")

    // The writer made afterwards registers the same objects: nothing is announced twice.
    getEventLogger({}, { plugin: pkg.name, label: "T-Kassa", events, translations, package: pkg })
    expect(table).toHaveLength(2)
    expect(takePendingEventSources()).toEqual([])
  })
})
