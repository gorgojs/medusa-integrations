/**
 * Fills a VictoriaLogs with `--events` records (1 000 000 by default) over the last `--days` days
 * (7), shaped like a store's journal (see `records.ts`), and waits until all of them are searchable.
 * The probes `admin-api.ts` asks for are saved next to the reports.
 *
 *   node --import tsx scripts/load/seed.ts [--url http://localhost:9429] [--events 1000000] [--days 7]
 */
import { mkdirSync, writeFileSync } from "fs"
import { join } from "path"
import { VictoriaLogsProvider } from "../../src/providers/event-log-victorialogs/service"
import type { LogRecord } from "../../src/types"
import { generateRecords, PROBE } from "./records"
import { log, parseArgs, RESULTS_DIR, saveReport, sleep } from "./lib"

const args = parseArgs()
const url = args.url ?? "http://localhost:9429"
const total = Number(args.events ?? 1_000_000)
const days = Number(args.days ?? 7)
const BATCH = 1000
const CONCURRENCY = 4

async function main() {
  const vl = new VictoriaLogsProvider({}, { url, timeout_ms: 30_000 })
  const before = await vl.count({})
  if (before) log(`VictoriaLogs at ${url} already has ${before} events in its retention; the seed adds to them`)

  const to = Date.now() - 60_000
  const from = to - days * 86_400_000
  const records = generateRecords(total, from, to)
  const probes: { run_id?: string; event_id?: string; finished_run_id?: string } = {}

  let written = 0
  const started = performance.now()
  const nextBatch = (): LogRecord[] => {
    const batch: LogRecord[] = []
    for (let r = records.next(); !r.done; r = records.next()) {
      const record = r.value
      if (written + batch.length === Math.floor(total / 2)) {
        probes.event_id = record.id
        probes.run_id = record.runId ?? undefined
      }
      if (record.status && !probes.finished_run_id && written > total / 3) probes.finished_run_id = record.runId ?? undefined
      batch.push(record)
      if (batch.length === BATCH) break
    }
    return batch
  }
  let lastLog = 0
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let batch = nextBatch(); batch.length; batch = nextBatch()) {
        for (let attempt = 1; ; attempt++) {
          try {
            await vl.export(batch, { "service.name": "medusa" })
            break
          } catch (error) {
            if (attempt >= 5) throw error
            await sleep(500 * attempt)
          }
        }
        written += batch.length
        if (performance.now() - lastLog > 5000) {
          lastLog = performance.now()
          log(`${written} / ${total}`)
        }
      }
    })
  )
  const writeMs = performance.now() - started

  // VictoriaLogs makes fresh data searchable within seconds; wait until the count says so.
  const waitStart = performance.now()
  let seen = 0
  while (performance.now() - waitStart < 120_000) {
    seen = await vl.count({ from: new Date(from - 1), to: new Date(to + 1) })
    if (seen >= total) break
    await sleep(500)
  }
  const searchableMs = performance.now() - waitStart

  const probe = { url, from: new Date(from).toISOString(), to: new Date(to).toISOString(), events: total, ...probes, ...PROBE }
  mkdirSync(RESULTS_DIR, { recursive: true })
  writeFileSync(join(RESULTS_DIR, "seed-probe.json"), JSON.stringify(probe, null, 2))
  const path = saveReport("seed", {
    url,
    events: total,
    days,
    batch: BATCH,
    concurrency: CONCURRENCY,
    write_s: Math.round(writeMs / 100) / 10,
    events_per_s: Math.round((total / writeMs) * 1000),
    searchable_after_write_ms: Math.round(searchableMs),
    counted: seen,
  })
  log(`wrote ${total} in ${(writeMs / 1000).toFixed(1)} s, all searchable ${Math.round(searchableMs)} ms later (count ${seen}). Report: ${path}`)
}

main().then(
  () => process.exit(0),
  (error) => {
    log(String(error?.stack ?? error))
    process.exit(1)
  }
)
