import { beforeAll, describe, expect, it } from "@jest/globals"
import type { AbstractEventLogProvider } from "../modules/event-log/utils"
import { ulid } from "../lib/ulid"
import type { LogQuery, LogRecord } from "../types"

export type ConformanceOptions = {
  /**
   * Waits until written records are readable. VictoriaLogs makes a batch searchable after about a
   * second; an in-memory storage needs nothing.
   */
  settle?: () => Promise<void>
}

/**
 * The contract every readable storage keeps: what is written comes back, each filter narrows the
 * same way, facets compare numbers as numbers, pages are newest first or sorted by a column and
 * continue without gaps or repeats, and an event is found by its id. Run it from a jest spec:
 *
 * ```ts
 * runEventLogProviderConformance("event-log-acme", () => new AcmeEventLogProvider({}, { url }))
 * ```
 */
export function runEventLogProviderConformance(
  name: string,
  makeProvider: () => AbstractEventLogProvider | Promise<AbstractEventLogProvider>,
  options: ConformanceOptions = {}
): void {
  describe(`${name}: event log provider conformance`, () => {
    // Every run writes its own source, so a storage shared between runs still answers only for this one.
    const source = `test:${ulid().toLowerCase()}`
    const runId = `run_${ulid()}`
    const base = Date.now() - 60_000
    let provider: AbstractEventLogProvider
    let records: LogRecord[]

    const query = (q: Partial<LogQuery> = {}): LogQuery => ({ source: [source], limit: 100, ...q })

    beforeAll(async () => {
      provider = await makeProvider()
      records = Array.from({ length: 7 }, (_, i): LogRecord => ({
        id: ulid(base + i * 1000),
        time: base + i * 1000,
        level: i === 3 ? "error" : i === 5 ? "warn" : "info",
        name: i === 0 ? "sync.started" : i === 6 ? "sync.finished" : "sync.batch.imported",
        message: i === 3 ? "Batch failed: Timeout from the API" : `Batch ${i} imported`,
        source,
        instanceId: null,
        runId: i < 4 ? runId : null,
        status: i === 6 ? "partial" : null,
        durationMs: i === 6 ? 6000 : null,
        attributes: {
          created: i * 10,
          kind: i % 2 ? "odd" : "even",
          nested: { deep: [i] },
          ...(i === 2 ? { orders: ["order_a", "order_b"] } : {}),
        },
      }))
      // Two records in the same millisecond: the order between them is the id.
      records.push({ ...records[6], id: ulid(base + 6000), name: "sync.cleaned", status: null, durationMs: null })
      await provider.export(records, { "service.name": "medusa" })
      await options.settle?.()
    }, 30_000)

    const ids = (events: { id: string }[]) => events.map((e) => e.id)
    const newestFirst = () => [...records].sort((a, b) => (a.id < b.id ? 1 : -1)).map((r) => r.id)

    it("reads back everything written, newest first, ties broken by id", async () => {
      const page = await provider.query!(query())
      expect(ids(page.events)).toEqual(newestFirst())
      expect(page.next).toBeUndefined()
    })

    it("keeps fields and typed attributes", async () => {
      const page = await provider.query!(query({ event: ["sync.finished"] }))
      expect(page.events).toHaveLength(1)
      const [event] = page.events
      expect(event).toMatchObject({
        level: "info",
        event: "sync.finished",
        message: "Batch 6 imported",
        source,
        status: "partial",
        duration_ms: 6000,
      })
      expect(event.attributes).toEqual({ created: 60, kind: "even", nested: { deep: [6] } })
      expect(new Date(event.time).getTime()).toBe(base + 6000)
    })

    it("filters by level, event, run and finished", async () => {
      expect(ids((await provider.query!(query({ level: ["error", "warn"] }))).events)).toEqual([records[5].id, records[3].id])
      expect((await provider.query!(query({ event: ["sync.started", "sync.cleaned"] }))).events).toHaveLength(2)
      expect((await provider.query!(query({ runId }))).events).toHaveLength(4)
      expect(ids((await provider.query!(query({ finished: true }))).events)).toEqual([records[6].id])
    })

    it("searches the message case-insensitively", async () => {
      expect(ids((await provider.query!(query({ text: "timeout" }))).events)).toEqual([records[3].id])
    })

    it("searches part of the event name, and the exact id of an event or a run", async () => {
      expect(ids((await provider.query!(query({ text: "CLEANED" }))).events)).toEqual([records[7].id])
      expect(ids((await provider.query!(query({ text: records[2].id }))).events)).toEqual([records[2].id])
      expect((await provider.query!(query({ text: runId }))).events).toHaveLength(4)
    })

    it("filters on facets: equality, any of, numeric comparisons", async () => {
      expect((await provider.query!(query({ facets: [{ key: "kind", op: "=", value: "odd" }] }))).events).toHaveLength(3)
      expect(
        (await provider.query!(query({ facets: [{ key: "kind", op: "in", value: ["odd", "even"] }] }))).events
      ).toHaveLength(8)
      // 40 > 9 as a number, while "40" < "9" as a string.
      const over = await provider.query!(query({ facets: [{ key: "created", op: ">", value: 9 }] }))
      expect(over.events.map((e) => e.attributes.created).sort()).toEqual([10, 20, 30, 40, 50, 60, 60])
      const range = await provider.query!(
        query({ facets: [{ key: "created", op: ">=", value: 20 }, { key: "created", op: "<", value: 40 }] })
      )
      expect(range.events).toHaveLength(2)
    })

    it("finds a value in a list, a whole value only", async () => {
      expect(ids((await provider.query!(query({ facets: [{ key: "orders", op: "has", value: "order_b" }] }))).events)).toEqual([
        records[2].id,
      ])
      expect((await provider.query!(query({ facets: [{ key: "orders", op: "has", value: "order" }] }))).events).toHaveLength(0)
    })

    it("matches any of several filters", async () => {
      const any = await provider.query!(
        query({
          anyFacets: [
            { key: "kind", op: "=", value: "odd" },
            { key: "orders", op: "has", value: "order_a" },
          ],
        })
      )
      expect(ids(any.events).sort()).toEqual([records[1].id, records[2].id, records[3].id, records[5].id].sort())
      // Any of them, and every other filter as well.
      const narrowed = await provider.query!(
        query({ level: ["info"], anyFacets: [{ key: "kind", op: "=", value: "odd" }, { key: "created", op: "=", value: "20" }] })
      )
      expect(ids(narrowed.events).sort()).toEqual([records[1].id, records[2].id].sort())
    })

    it("pages with a cursor without gaps or repeats", async () => {
      const seen: string[] = []
      let cursor: string | undefined
      for (let i = 0; i < 10; i++) {
        const page = await provider.query!(query({ limit: 3, cursor }))
        seen.push(...ids(page.events))
        cursor = page.next
        if (!cursor) break
      }
      expect(seen).toEqual(newestFirst())
    })

    it("sorts by a column, a level by severity, ties newest first", async () => {
      const byId = (...i: number[]) => i.map((n) => records[n].id)
      const infos = byId(7, 6, 4, 2, 1, 0).sort((a, b) => (a < b ? 1 : -1))
      expect(ids((await provider.query!(query({ order: { field: "level", desc: true } }))).events)).toEqual([
        ...byId(3, 5),
        ...infos,
      ])
      expect(ids((await provider.query!(query({ order: { field: "level", desc: false } }))).events)).toEqual([
        ...infos,
        ...byId(5, 3),
      ])
      expect(ids((await provider.query!(query({ order: { field: "event", desc: false } }))).events)).toEqual(
        byId(5, 4, 3, 2, 1, 7, 6, 0)
      )
      expect(ids((await provider.query!(query({ order: { field: "time", desc: false } }))).events)).toEqual(
        newestFirst().reverse()
      )
    })

    it("pages a sorted list by offset without gaps or repeats", async () => {
      const order = { field: "event", desc: true } as const
      const all = ids((await provider.query!(query({ order }))).events)
      const seen: string[] = []
      for (let offset = 0; offset < 12; offset += 3) {
        const page = await provider.query!(query({ order, offset, limit: 3 }))
        seen.push(...ids(page.events))
        if (!page.next) break
      }
      expect(seen).toEqual(all)
      expect(ids((await provider.query!(query({ offset: 6, limit: 3 }))).events)).toEqual(newestFirst().slice(6))
    })

    it("limits by time", async () => {
      const page = await provider.query!(query({ from: new Date(base + 4500), to: new Date(base + 5500) }))
      expect(ids(page.events)).toEqual([records[5].id])
    })

    it("counts what the same filters read, when it counts at all", async () => {
      if (!provider.count) return
      const { limit: _limit, ...all } = query()
      expect(await provider.count(all)).toBe(records.length)
      expect(await provider.count({ ...all, level: ["error", "warn"] })).toBe(2)
      expect(await provider.count({ ...all, facets: [{ key: "kind", op: "=", value: "odd" }] })).toBe(3)
      expect(await provider.count({ ...all, from: new Date(base + 4500), to: new Date(base + 5500) })).toBe(1)
    })

    it("counts events per level in time slices, when it can", async () => {
      if (!provider.histogram) return
      const { limit: _limit, ...all } = query()
      const step = 2000
      const buckets = await provider.histogram({ ...all, from: new Date(base - step), to: new Date(base + 10_000), stepMs: step })
      const total = (level: string) =>
        buckets.reduce((sum, b) => sum + ((b.counts as Record<string, number>)[level] ?? 0), 0)
      expect(total("info")).toBe(records.length - 2)
      expect(total("error")).toBe(1)
      expect(total("warn")).toBe(1)
      for (const bucket of buckets) expect(new Date(bucket.time).getTime() % step).toBe(0)
      // The error at base + 3 s is in the slice that starts at the multiple of the step before it.
      const errorSlice = Math.floor((base + 3000) / step) * step
      expect(buckets.find((b) => new Date(b.time).getTime() === errorSlice)?.counts.error).toBe(1)
    })

    it("finds one event by id, and nothing for an unknown id", async () => {
      expect((await provider.get!(records[2].id))?.message).toBe("Batch 2 imported")
      expect(await provider.get!(ulid(base))).toBeNull()
    })
  })
}

export { recordMatches } from "../providers/event-log-local/service"
