import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { getEventLogger } from "@gorgo/medusa-integration"
import { createAdminHeaders } from "../utils/admin"

jest.setTimeout(120 * 1000)

const SOURCE = "integration:test"

/**
 * The journal end to end: an integration writes through `getEventLogger`, `@gorgo/medusa-event-log`
 * queues it into `event-log-local`, and the Admin routes read it back with filters, facets, a cursor and a sort order.
 */
medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let headers: { headers: { authorization: string } }
    const ids: Record<string, string> = {}

    const get = (url: string) => api.get(url, headers).catch((e: any) => e.response)

    beforeAll(async () => {
      headers = await createAdminHeaders(api, getContainer())
      const container = getContainer()
      const log = getEventLogger(container, { integration: "test", instanceId: "a" })
      const run = await log.startRun("sync", { type: "full" })
      await log.info("progress 50%")
      await log.warn("slow API", { event: "sync.batch.slow", attributes: { api_key: "secret", took_ms: 4000 } })
      await log.finishRun("partial", { problems: 2, reason: "timeout", error: "Timeout from the API" })
      await log.startRun("sync", { type: "delta" })
      await log.finishRun("succeeded", { problems: 0, reason: "done" })
      ids.run = run.id
      // Another integration's default instance, written without an instance id.
      await getEventLogger(container, { integration: "other" }).event("sync.checked")
      await container.resolve("gorgoEventLog").flush()
    })

    it("reads one instance, or the events written without one", async () => {
      const a = await get(`/admin/event-log?source=${SOURCE}&instance=a`)
      expect(a.status).toBe(200)
      expect(a.data.events).toHaveLength(5)
      expect(a.data.events.every((e: any) => e.instance_id === "a")).toBe(true)
      const none = await get(`/admin/event-log?instance=`)
      expect(none.data.events.map((e: any) => [e.source, e.event, e.instance_id])).toEqual([
        ["integration:other", "sync.checked", null],
      ])
    })

    it("lists the storage it writes to", async () => {
      const res = await get("/admin/event-log/storages")
      expect(res.status).toBe(200)
      expect(res.data.storages).toEqual([
        expect.objectContaining({
          id: "local",
          provider: "event-log-local",
          readable: true,
          is_default: true,
          enabled: true,
          address: null,
          capacity: 5000,
          level: "info",
        }),
      ])
    })

    it("serves the integration catalogs by source with merged facets", async () => {
      const res = await get("/admin/event-log/schema")
      expect(res.status).toBe(200)
      expect(res.data.catalogs[SOURCE]["sync.finished"].label).toBe("test.events.syncFinished.label")
      // Merged over every catalog: Medusa's own, from the bridge of `events`, adds its ids.
      expect(res.data.facets).toEqual(expect.objectContaining({ problems: "count", reason: "code" }))
    })

    it("knows an integration's translations from start, though its writer gives none", async () => {
      const journal = getContainer().resolve("gorgoEventLog")
      await journal.flush()
      const [row] = await journal.listEventLogSources({ source: SOURCE })
      expect(row.translations.ru.test.events.syncFinished.label).toBe("Синхронизация завершена")
      expect(row.catalog["sync.finished"]).toBeDefined()
    })

    it("keeps a plugin's catalog and name in the database", async () => {
      const container = getContainer()
      const journal = container.resolve("gorgoEventLog")
      const events = { "payment.created": { label: "acme.events.paymentCreated.label" } }
      await getEventLogger(container, { plugin: "@acme/medusa-pay", label: "Acme Pay", events }).event("payment.created")
      await journal.flush()

      const [row] = await journal.listEventLogSources({ source: "plugin:@acme/medusa-pay" })
      expect(row).toMatchObject({ label: "Acme Pay", catalog: events })
    })

    it("keeps a plugin's translations, package and hash in the database", async () => {
      const container = getContainer()
      const journal = container.resolve("gorgoEventLog")
      const events = { "payment.refunded": { label: "acme.journal.refunded" } }
      const translations = { en: { acme: { journal: { refunded: "Refunded" } } }, ru: { acme: { journal: { refunded: "Возвращён" } } } }
      const pkg = { name: "@acme/medusa-refunds", version: "2.0.0" }
      await getEventLogger(container, { plugin: pkg.name, label: "Acme Refunds", events, translations, package: pkg }).event(
        "payment.refunded"
      )
      await journal.flush()

      const [row] = await journal.listEventLogSources({ source: `plugin:${pkg.name}` })
      expect(row).toMatchObject({
        label: "Acme Refunds",
        catalog: events,
        translations,
        package_name: pkg.name,
        package_version: "2.0.0",
        hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      })
    })

    it("hands the kept sources to the storages after a restart", async () => {
      const journal = getContainer().resolve("gorgoEventLog")
      await journal.createEventLogSources({
        source: "plugin:@acme/medusa-lazy",
        label: "Acme Lazy",
        catalog: { "payment.captured": {} },
        package_name: "@acme/medusa-lazy",
        package_version: "1.0.0",
      })
      journal.stored_ = undefined
      const heard: any[] = []
      journal.providers_.onSource((info: any) => heard.push(info))
      await journal.rememberStoredSources()

      const lazy = heard.find((info) => info.source === "plugin:@acme/medusa-lazy")
      expect(lazy).toMatchObject({
        label: "Acme Lazy",
        package: { name: "@acme/medusa-lazy", version: "1.0.0" },
        hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      })
      // The row was kept before the hash existed; it gets the same hash written back.
      await journal.flush()
      const [row] = await journal.listEventLogSources({ source: "plugin:@acme/medusa-lazy" })
      expect(row.hash).toBe(lazy.hash)

      // Another process then writes a newer catalog: Admin shows it, not the copy from the start.
      const newer = { "payment.captured": { label: "acme.eventLog.captured" } }
      await journal.updateEventLogSources({ id: row.id, catalog: newer, label: "Acme Lazy 2" })
      journal.stored_ = undefined
      const res = await get("/admin/event-log/schema")
      expect(res.data.catalogs["plugin:@acme/medusa-lazy"]).toEqual(newer)
      expect(res.data.labels["plugin:@acme/medusa-lazy"]).toBe("Acme Lazy 2")
    })

    it("serves the catalogs another process kept", async () => {
      const journal = getContainer().resolve("gorgoEventLog")
      const events = { "feed.exported": { label: "feed.events.exported.label" } }
      await journal.createEventLogSources({ source: "plugin:@acme/medusa-feed", label: "Acme Feed", catalog: events })
      journal.stored_ = undefined

      const res = await get("/admin/event-log/schema")
      expect(res.data.catalogs["plugin:@acme/medusa-feed"]).toEqual(events)
      expect(res.data.labels["plugin:@acme/medusa-feed"]).toBe("Acme Feed")
    })

    it("reads events newest first, without unnamed info, masked", async () => {
      const res = await get(`/admin/event-log?source=${SOURCE}`)
      expect(res.status).toBe(200)
      expect(res.data.state).toBe("ok")
      expect(res.data.storage).toBe("local")
      const names = res.data.events.map((e: any) => e.event)
      expect(names).toEqual(["sync.finished", "sync.started", "sync.finished", "sync.batch.slow", "sync.started"])
      const slow = res.data.events[3]
      expect(slow).toMatchObject({ level: "warn", source: SOURCE, instance_id: "a", run_id: ids.run })
      expect(slow.attributes).toEqual({ api_key: "[redacted]", took_ms: 4000 })
      ids.slow = slow.id
    })

    it("filters by facets and the finished flag", async () => {
      const over = await get(`/admin/event-log?attr[problems][gt]=0`)
      expect(over.data.events.map((e: any) => e.attributes.reason)).toEqual(["timeout"])
      const any = await get(`/admin/event-log?attr[reason][0]=timeout&attr[reason][1]=done`)
      expect(any.data.events).toHaveLength(2)
      const finished = await get(`/admin/event-log?finished=true&limit=1`)
      expect(finished.data.events[0]).toMatchObject({ status: "succeeded" })
    })

    it("pages with a cursor", async () => {
      const first = await get(`/admin/event-log?source=${SOURCE}&limit=3`)
      expect(first.data.events).toHaveLength(3)
      expect(first.data.next).toBe(first.data.events[2].id)
      // The total of the filters, the same on every page.
      expect(first.data.count).toBe(5)
      const second = await get(`/admin/event-log?source=${SOURCE}&limit=3&cursor=${first.data.next}`)
      expect(second.data.events.map((e: any) => e.event)).toEqual(["sync.batch.slow", "sync.started"])
      expect(second.data.next).toBeNull()
      expect(second.data.count).toBe(5)
    })

    it("sorts by a column, ties newest first, and pages by offset", async () => {
      const all = await get(`/admin/event-log?source=${SOURCE}&order=event`)
      expect(all.data.events.map((e: any) => e.event)).toEqual([
        "sync.batch.slow",
        "sync.finished",
        "sync.finished",
        "sync.started",
        "sync.started",
      ])
      expect(all.data.events[1].status).toBe("succeeded")
      const page = await get(`/admin/event-log?source=${SOURCE}&order=event&offset=3&limit=2`)
      expect(page.data.events.map((e: any) => e.id)).toEqual(all.data.events.slice(3).map((e: any) => e.id))
      expect(page.data.next).toBeNull()
      expect(page.data.count).toBe(5)
      expect((await get(`/admin/event-log?order=message`)).status).toBe(400)
    })

    it("refuses filters nobody declared and limits over 100", async () => {
      expect((await get(`/admin/event-log?attr[error]=x`)).status).toBe(400)
      expect((await get(`/admin/event-log?attr[reason][gt]=1`)).status).toBe(400)
      expect((await get(`/admin/event-log?limit=500`)).status).toBe(400)
      expect((await get(`/admin/event-log?cursor=x%22%7Cdelete`)).status).toBe(400)
    })

    it("reads one event by id, 404 for an unknown one", async () => {
      const res = await get(`/admin/event-log/${ids.slow}`)
      expect(res.status).toBe(200)
      expect(res.data.event.event).toBe("sync.batch.slow")
      expect((await get(`/admin/event-log/01JBX0000000000000000000ZZ`)).status).toBe(404)
    })

    it("searches part of the event name and the exact id of a run", async () => {
      const byName = await get(`/admin/event-log?source=${SOURCE}&q=batch.SLOW`)
      expect(byName.data.events.map((e: any) => e.id)).toEqual([ids.slow])
      const byRun = await get(`/admin/event-log?q=${ids.run}`)
      const run = await get(`/admin/event-log?run_id=${ids.run}`)
      expect(byRun.data.events.map((e: any) => e.id)).toEqual(run.data.events.map((e: any) => e.id))
    })

    it("counts events per level in time slices for the chart", async () => {
      const res = await get(`/admin/event-log/histogram?source=${SOURCE}`)
      expect(res.status).toBe(200)
      expect(res.data.state).toBe("ok")
      // The last 24 hours by default, in slices of 30 minutes.
      expect(res.data.step_ms).toBe(30 * 60_000)
      expect(res.data.buckets.length).toBeGreaterThanOrEqual(48)
      const total = res.data.buckets.reduce(
        (sum: number, b: any) => sum + Object.values(b.counts as Record<string, number>).reduce((a, n) => a + n, 0),
        0
      )
      const list = await get(`/admin/event-log?source=${SOURCE}`)
      expect(total).toBe(list.data.count)
      const warn = res.data.buckets.reduce((sum: number, b: any) => sum + (b.counts.warn ?? 0), 0)
      expect(warn).toBe((await get(`/admin/event-log?source=${SOURCE}&level=warn`)).data.count)
    })

    it("sends a test event straight to the storage", async () => {
      const res = await api.post(`/admin/event-log/storages/local/send-test`, {}, headers)
      expect(res.data).toMatchObject({ ok: true })
      expect(res.data.steps.map((s: any) => [s.step, s.state])).toEqual([
        ["reachable", "ok"],
        ["written", "ok"],
        ["found", "ok"],
      ])
      const read = await get(`/admin/event-log?event=event_log.test_sent`)
      expect(read.data.events.map((e: any) => e.id)).toEqual([res.data.event_id])
    })

    it("rejects an unauthenticated request", async () => {
      expect((await api.get("/admin/event-log").catch((e: any) => e.response)).status).toBe(401)
    })
  },
})
