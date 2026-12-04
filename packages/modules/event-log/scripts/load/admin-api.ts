/**
 * What Admin asks VictoriaLogs for, on the volume `seed.ts` wrote (1 000 000 events over 7 days):
 * a page of the list with each filter, the count for its pagination, the volume chart, an event by
 * id. Each request runs 2 times to warm up and `--repeat` times (20) measured.
 *
 * A list page is the page and its count in parallel, as `GET /admin/event-log` does. Thresholds,
 * p95, agreed on 16.11: a list page 500 ms; the count and the chart 1 s for 24 hours, 2 s for 7 days
 * and longer.
 *
 *   node --import tsx scripts/load/admin-api.ts [--url http://localhost:9429] [--repeat 20]
 *     [--http http://localhost:9000 --token <admin JWT>]
 *
 * `--http` also runs a few of the same requests through the routes of a running Medusa that reads
 * the same VictoriaLogs, to see what Medusa adds on top.
 */
import { readFileSync } from "fs"
import { join } from "path"
import EventLogProviderService from "../../src/modules/event-log/services/event-log-provider"
import { VictoriaLogsProvider } from "../../src/providers/event-log-victorialogs/service"
import { histogramStep } from "../../src/api/admin/event-log/histogram/route"
import type { LogCountQuery, LogQuery } from "../../src/types"
import { log, mapValues, parseArgs, percentiles, round, saveReport } from "./lib"

const args = parseArgs()
const url = args.url ?? "http://localhost:9429"
const repeat = Number(args.repeat ?? 20)
const PAGE = 50
const DAY = 86_400_000

type Probe = {
  from: string
  to: string
  events: number
  run_id: string
  event_id: string
  finished_run_id: string
  source: string
  instance: string
  event: string
  facet: { key: string; value: string }
  amountAbove: number
  rareText: string
  rareSku: string
}

const probe = JSON.parse(readFileSync(join(__dirname, "../../.load-results/seed-probe.json"), "utf8")) as Probe
/** "Now" for the periods: the end of the seeded data, so 24 hours always holds a day of it. */
const now = new Date(probe.to).getTime()
const period = (days: number) => ({ from: new Date(now - days * DAY), to: new Date(now) })
const periodName = (days: number) => (days === 1 ? "24h" : `${days}d`)

type Case = { name: string; days: number | null; query: Omit<LogQuery, "limit"> }

const CASES: Case[] = [
  { name: "no filter", days: 1, query: {} },
  { name: "no filter", days: 7, query: {} },
  { name: "no filter", days: 30, query: {} },
  { name: "level=error", days: 7, query: { level: ["error"] } },
  { name: "level=warn,error", days: 30, query: { level: ["warn", "error"] } },
  { name: "source", days: 7, query: { source: [probe.source] } },
  { name: "source+instance", days: 7, query: { source: ["integration:yookassa"], instance: probe.instance } },
  { name: "event", days: 7, query: { event: [probe.event] } },
  { name: "finished runs", days: 30, query: { finished: true } },
  { name: "run (run view)", days: null, query: { runId: probe.run_id } },
  { name: "text, rare", days: 7, query: { text: probe.rareText } },
  { name: "text, one sku", days: 30, query: { text: probe.rareSku } },
  { name: "text, common", days: 7, query: { text: "imported" } },
  { name: "text = event id", days: 30, query: { text: probe.event_id } },
  { name: "facet reason", days: 7, query: { facets: [{ key: probe.facet.key, op: "=", value: probe.facet.value }] } },
  { name: "facet price>", days: 7, query: { facets: [{ key: "price", op: ">", value: probe.amountAbove }] } },
  { name: "sort level desc", days: 7, query: { order: { field: "level", desc: true } } },
  { name: "sort source asc", days: 7, query: { order: { field: "source", desc: false } } },
  { name: "sort event asc", days: 30, query: { order: { field: "event", desc: false } } },
  { name: "offset 5000", days: 7, query: { offset: 5000 } },
  { name: "sorted offset 5000", days: 7, query: { order: { field: "level", desc: true }, offset: 5000 } },
]

async function time<T>(fn: () => Promise<T>): Promise<{ ms: number[]; cold: number; last: T }> {
  let last!: T
  let cold = 0
  for (let i = 0; i < 2; i++) {
    const t0 = performance.now()
    last = await fn()
    if (i === 0) cold = performance.now() - t0
  }
  const ms: number[] = []
  for (let i = 0; i < repeat; i++) {
    const t0 = performance.now()
    last = await fn()
    ms.push(performance.now() - t0)
  }
  return { ms, cold, last }
}

const stat = (ms: number[]) => mapValues(percentiles(ms), (v) => round(v, 0))
const limitFor = (days: number | null) => (days === 1 ? 1000 : 2000)

async function viaProvider(service: EventLogProviderService) {
  const rows: unknown[] = []
  for (const c of CASES) {
    const bounds = c.days ? period(c.days) : {}
    const query: LogQuery = { ...bounds, ...c.query, limit: PAGE }
    const { cursor: _c, order: _o, offset: _off, limit: _l, ...filter } = query
    const countQuery = filter as LogCountQuery

    const page = await time(() => service.query(query))
    const count = await time(() => service.count(countQuery))
    // What the route does: both at once.
    const list = await time(() => Promise.all([service.query(query), service.count(countQuery)]))
    // The next page by cursor, when the list pages that way.
    const next = page.last.next && !c.query.order && !c.query.offset
      ? await time(() => service.query({ ...query, cursor: page.last.next }))
      : null
    const listP95 = stat(list.ms).p95
    const countP95 = stat(count.ms).p95
    const row = {
      case: c.name,
      period: c.days ? periodName(c.days) : "run",
      matched: count.last,
      page_events: page.last.events.length,
      list_ms: stat(list.ms),
      list_cold_ms: round(list.cold, 0),
      page_ms: stat(page.ms),
      count_ms: stat(count.ms),
      next_page_ms: next ? stat(next.ms) : null,
      list_ok: listP95 <= 500,
      count_ok: countP95 <= limitFor(c.days),
    }
    log(`${row.case} [${row.period}]: ${row.matched} matched; list p50 ${row.list_ms.p50} / p95 ${row.list_ms.p95} ms; count p95 ${row.count_ms.p95} ms${row.list_ok && row.count_ok ? "" : "  ← over"}`)
    rows.push(row)
  }
  return rows
}

async function histograms(service: EventLogProviderService) {
  const rows: unknown[] = []
  const cases: Case[] = [
    { name: "no filter", days: 1, query: {} },
    { name: "no filter", days: 7, query: {} },
    { name: "no filter", days: 30, query: {} },
    { name: "level=error", days: 7, query: { level: ["error"] } },
    { name: "source", days: 7, query: { source: [probe.source] } },
    { name: "text, common", days: 7, query: { text: "imported" } },
    { name: "facet reason", days: 7, query: { facets: [{ key: probe.facet.key, op: "=", value: probe.facet.value }] } },
  ]
  for (const c of cases) {
    const { from, to } = period(c.days!)
    const stepMs = histogramStep(to.getTime() - from.getTime())
    const result = await time(() => service.histogram({ ...c.query, from, to, stepMs }))
    const row = {
      case: c.name,
      period: periodName(c.days!),
      step_ms: stepMs,
      buckets: result.last?.length ?? 0,
      ms: stat(result.ms),
      cold_ms: round(result.cold, 0),
      ok: stat(result.ms).p95 <= limitFor(c.days),
    }
    log(`histogram ${row.case} [${row.period}]: p50 ${row.ms.p50} / p95 ${row.ms.p95} ms${row.ok ? "" : "  ← over"}`)
    rows.push(row)
  }
  return rows
}

async function byId(service: EventLogProviderService) {
  const result = await time(() => service.get(probe.event_id))
  if (!result.last) log(`get: ${probe.event_id} not found`)
  return { found: !!result.last, ms: stat(result.ms), cold_ms: round(result.cold, 0) }
}

/** The same requests through Medusa's routes, which add auth, validation, the schema read and JSON. */
async function viaHttp(base: string, token: string) {
  const day = period(1)
  const week = period(7)
  const iso = (d: Date) => d.toISOString()
  const requests: { name: string; path: string }[] = [
    { name: "list, no filter [24h]", path: `/admin/event-log?limit=${PAGE}&start=${iso(day.from)}&end=${iso(day.to)}` },
    { name: "list, no filter [7d]", path: `/admin/event-log?limit=${PAGE}&start=${iso(week.from)}&end=${iso(week.to)}` },
    { name: "list, level=error [7d]", path: `/admin/event-log?limit=${PAGE}&level=error&start=${iso(week.from)}&end=${iso(week.to)}` },
    { name: "list, text rare [7d]", path: `/admin/event-log?limit=${PAGE}&q=${encodeURIComponent(probe.rareText)}&start=${iso(week.from)}&end=${iso(week.to)}` },
    { name: "list, run", path: `/admin/event-log?limit=${PAGE}&run_id=${probe.run_id}` },
    { name: "histogram [24h]", path: `/admin/event-log/histogram?start=${iso(day.from)}&end=${iso(day.to)}` },
    { name: "histogram [7d]", path: `/admin/event-log/histogram?start=${iso(week.from)}&end=${iso(week.to)}` },
    { name: "event by id", path: `/admin/event-log/${probe.event_id}` },
  ]
  const rows: unknown[] = []
  for (const r of requests) {
    const result = await time(async () => {
      const response = await fetch(base.replace(/\/+$/, "") + r.path, { headers: { Authorization: `Bearer ${token}` } })
      const body = (await response.json()) as { state?: string; count?: number }
      if (!response.ok) throw new Error(`${r.path}: HTTP ${response.status} ${JSON.stringify(body).slice(0, 200)}`)
      return body
    })
    const row = { request: r.name, state: result.last.state ?? null, count: result.last.count ?? null, ms: stat(result.ms) }
    log(`http ${row.request}: p50 ${row.ms.p50} / p95 ${row.ms.p95} ms (${row.state ?? "ok"})`)
    rows.push(row)
  }
  return rows
}

async function main() {
  const provider = new VictoriaLogsProvider({}, { url, timeout_ms: 30_000 })
  const service = new EventLogProviderService([{ id: "vl", identifier: "event-log-victorialogs", isDefault: true, provider }])
  const total = await service.count({ ...period(30) })
  log(`${total} events in the last 30 days of the seed (seeded ${probe.events})`)

  const report: Record<string, unknown> = {
    url,
    repeat,
    page_size: PAGE,
    events_in_storage: total,
    thresholds_p95_ms: { list: 500, count_and_histogram_24h: 1000, count_and_histogram_7d_and_longer: 2000 },
  }
  report.list = await viaProvider(service)
  report.histogram = await histograms(service)
  report.get = await byId(service)
  if (args.http) {
    if (!args.token) throw new Error("--http needs --token: an admin JWT from POST /auth/user/emailpass")
    report.http = await viaHttp(args.http, args.token)
  }
  const list = report.list as { list_ok: boolean; count_ok: boolean }[]
  const hist = report.histogram as { ok: boolean }[]
  report.passed = list.every((r) => r.list_ok && r.count_ok) && hist.every((r) => r.ok)
  log(`${report.passed ? "all within thresholds" : "some requests are over the thresholds"}. Report: ${saveReport("admin-api", report)}`)
}

main().then(
  () => process.exit(0),
  (error) => {
    log(String(error?.stack ?? error))
    process.exit(1)
  }
)
