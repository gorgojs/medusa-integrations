/**
 * `event-log-local` with a full buffer: what a batch costs to add once it is full (every `export`
 * sorts the whole buffer), and how long Admin's requests take filtering it in memory. All of it runs
 * on the event loop of the Medusa process.
 *
 *   node --import tsx scripts/load/local.ts [--sizes 5000,50000,200000] [--repeat 20]
 */
import { LocalEventLogProvider } from "../../src/providers/event-log-local/service"
import type { LogCountQuery, LogQuery, LogRecord } from "../../src/types"
import { generateRecords, PROBE } from "./records"
import { log, mapValues, parseArgs, percentiles, round, saveReport } from "./lib"

const args = parseArgs()
const sizes = (args.sizes ?? "5000,50000,200000").split(",").map(Number)
const repeat = Number(args.repeat ?? 20)

const stat = (ms: number[]) => mapValues(percentiles(ms), (v) => round(v, 2))

async function measure(fn: () => Promise<unknown>) {
  await fn()
  const ms: number[] = []
  for (let i = 0; i < repeat; i++) {
    const t0 = performance.now()
    await fn()
    ms.push(performance.now() - t0)
  }
  return stat(ms)
}

async function bench(size: number) {
  const local = new LocalEventLogProvider({}, { max_events: size })
  const to = Date.now()
  const from = to - 86_400_000
  // Twice the buffer, so it is full and the oldest are being dropped.
  const records = [...generateRecords(size * 2, from, to, size)]
  const exportMs: number[] = []
  for (let i = 0; i < records.length; i += 100) {
    const batch: LogRecord[] = records.slice(i, i + 100)
    const t0 = performance.now()
    await local.export(batch)
    if (i >= size) exportMs.push(performance.now() - t0)
  }
  const someRun = records[records.length - size / 2].runId ?? undefined
  const day = { from: new Date(from), to: new Date(to) }
  const cases: { name: string; query: Omit<LogQuery, "limit"> }[] = [
    { name: "no filter", query: day },
    { name: "level=error", query: { ...day, level: ["error"] } },
    { name: "source", query: { ...day, source: [PROBE.source] } },
    { name: "run", query: { runId: someRun } },
    { name: "text, rare", query: { ...day, text: PROBE.rareText } },
    { name: "text, common", query: { ...day, text: "imported" } },
    { name: "facet reason", query: { ...day, facets: [{ key: PROBE.facet.key, op: "=", value: PROBE.facet.value }] } },
    { name: "sort level desc", query: { ...day, order: { field: "level", desc: true } } },
    { name: "offset 1000", query: { ...day, offset: 1000 } },
  ]
  const queries: unknown[] = []
  for (const c of cases) {
    const query: LogQuery = { ...c.query, limit: 50 }
    const { cursor: _c, order: _o, offset: _off, limit: _l, ...filter } = query
    const page = await measure(() => local.query(query))
    const count = await measure(() => local.count(filter as LogCountQuery))
    queries.push({ case: c.name, matched: await local.count(filter as LogCountQuery), page_ms: page, count_ms: count })
  }
  const histogram = await measure(() => local.histogram({ ...day, stepMs: 30 * 60_000 }))
  const get = await measure(() => local.get(records[records.length - size / 2].id))
  const result = { max_events: size, export_100_when_full_ms: stat(exportMs), queries, histogram_24h_ms: histogram, get_ms: get }
  const worst = Math.max(...(queries as { page_ms: { p95: number }; count_ms: { p95: number } }[]).map((q) => Math.max(q.page_ms.p95, q.count_ms.p95)))
  log(`max_events ${size}: export p50 ${result.export_100_when_full_ms.p50} ms, p99 ${result.export_100_when_full_ms.p99} ms; worst query p95 ${round(worst, 1)} ms; histogram p95 ${histogram.p95} ms; get p95 ${get.p95} ms`)
  return result
}

async function main() {
  const results: unknown[] = []
  for (const size of sizes) results.push(await bench(size))
  log(`report: ${saveReport("local", { repeat, results })}`)
}

main().then(
  () => process.exit(0),
  (error) => {
    log(String(error?.stack ?? error))
    process.exit(1)
  }
)
