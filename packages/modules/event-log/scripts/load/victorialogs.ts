/**
 * `event-log-victorialogs` against a real VictoriaLogs:
 *
 * - write: batches of 100 and 1000 straight through the provider, one and four at a time;
 * - visibility: how long an event takes from `export` to `get(id)` finding it, idle and under load;
 * - queue: the journal as Medusa runs it, `EventLogProviderService` with this provider, at 10 000
 *   events per second, to see whether one batch of 100 in flight keeps up.
 *
 *   docker run -d --name gorgo-victorialogs-load -p 9429:9428 victoriametrics/victoria-logs:v1.53.0
 *   node --expose-gc --import tsx scripts/load/victorialogs.ts [--url http://localhost:9429] [--only write,visibility,queue]
 *
 * Use a VictoriaLogs of its own: the script writes hundreds of thousands of events.
 */
import EventLogProviderService from "../../src/modules/event-log/services/event-log-provider"
import { VictoriaLogsProvider } from "../../src/providers/event-log-victorialogs/service"
import type { LogRecord } from "../../src/types"
import { generateRecords } from "./records"
import { log, mapValues, parseArgs, percentiles, round, saveReport, sleep } from "./lib"

const args = parseArgs()
const url = args.url ?? "http://localhost:9429"
const only = args.only?.split(",")

function provider() {
  return new VictoriaLogsProvider({}, { url })
}

async function write() {
  const results: unknown[] = []
  const total = Number(args["write-events"] ?? 200_000)
  for (const batch of [100, 1000]) {
    for (const concurrency of [1, 4]) {
      const vl = provider()
      const now = Date.now()
      const records = [...generateRecords(total, now - 60_000, now, batch * 10 + concurrency)]
      const batches: LogRecord[][] = []
      for (let i = 0; i < records.length; i += batch) batches.push(records.slice(i, i + batch))
      const latencies: number[] = []
      let next = 0
      let failed = 0
      const started = performance.now()
      await Promise.all(
        Array.from({ length: concurrency }, async () => {
          while (next < batches.length) {
            const b = batches[next++]
            const t0 = performance.now()
            try {
              await vl.export(b, { "service.name": "medusa" })
            } catch {
              failed += 1
            }
            latencies.push(performance.now() - t0)
          }
        })
      )
      const elapsed = performance.now() - started
      const result = {
        batch,
        concurrency,
        events: total,
        failed_batches: failed,
        events_per_s: Math.round((total / elapsed) * 1000),
        batch_ms: mapValues(percentiles(latencies), (v) => round(v, 1)),
      }
      log(`write batch ${batch} × ${concurrency}: ${result.events_per_s}/s, batch p50 ${result.batch_ms.p50} ms, p99 ${result.batch_ms.p99} ms`)
      results.push(result)
    }
  }
  return results
}

/** Export one event, then poll `get(id)` every 25 ms until it is there. */
async function visibleAfter(vl: VictoriaLogsProvider, seed: number): Promise<number> {
  const now = Date.now()
  const [record] = [...generateRecords(1, now, now + 1, seed)]
  const t0 = performance.now()
  await vl.export([record], { "service.name": "medusa" })
  for (;;) {
    if (await vl.get(record.id)) return performance.now() - t0
    if (performance.now() - t0 > 30_000) return Number.POSITIVE_INFINITY
    await sleep(25)
  }
}

async function visibility() {
  const vl = provider()
  const samples = Number(args["visibility-samples"] ?? 20)
  const idle: number[] = []
  for (let i = 0; i < samples; i++) idle.push(await visibleAfter(vl, 1000 + i))

  // The same while another writer pushes 10 000 events per second in batches of 100.
  let loading = true
  const background = (async () => {
    const bg = provider()
    let seed = 5000
    while (loading) {
      const now = Date.now()
      const t0 = performance.now()
      await bg.export([...generateRecords(100, now - 10, now, seed++)], { "service.name": "medusa" }).catch(() => {})
      await sleep(Math.max(0, 10 - (performance.now() - t0)))
    }
  })()
  await sleep(2000)
  const loaded: number[] = []
  for (let i = 0; i < samples; i++) loaded.push(await visibleAfter(vl, 2000 + i))
  loading = false
  await background

  const result = {
    samples,
    idle_ms: mapValues(percentiles(idle), (v) => round(v, 0)),
    under_10k_per_s_ms: mapValues(percentiles(loaded), (v) => round(v, 0)),
  }
  log(`visibility: idle p50 ${result.idle_ms.p50} ms, max ${result.idle_ms.max} ms; under load p50 ${result.under_10k_per_s_ms.p50} ms, max ${result.under_10k_per_s_ms.max} ms`)
  return result
}

/** The module's own queue in front of VictoriaLogs, fed at `rate` per second. */
async function queue() {
  const results: unknown[] = []
  const seconds = Number(args.seconds ?? 30)
  for (const rate of [1000, 5000, 10_000]) {
    const service = new EventLogProviderService(
      [{ id: "vl", identifier: "event-log-victorialogs", isDefault: true, provider: provider() }],
      { warn: () => {} }
    )
    const now = Date.now()
    const records = generateRecords(rate * seconds, now, now + seconds * 1000, rate)
    let queuedPeak = 0
    const started = performance.now()
    let done = 0
    const total = rate * seconds
    while (done < total) {
      const due = Math.min(total, Math.floor((rate * (performance.now() - started)) / 1000))
      while (done < due) {
        const record = records.next().value as LogRecord
        service.emit({
          name: record.name,
          source: record.source,
          level: record.level,
          message: record.message,
          instanceId: record.instanceId,
          runId: record.runId,
          status: record.status,
          durationMs: record.durationMs,
          attributes: record.attributes,
        })
        done++
      }
      queuedPeak = Math.max(queuedPeak, service.listStorages()[0].queued)
      await sleep(1)
    }
    const writing = performance.now() - started
    const atEnd = service.listStorages()[0]
    await service.flush()
    const state = service.listStorages()[0]
    const result = {
      rate,
      seconds,
      events: total,
      queued_peak: queuedPeak,
      queued_at_end_of_writing: atEnd.queued,
      sent_while_writing_per_s: Math.round((atEnd.sent / writing) * 1000),
      sent: state.sent,
      dropped: state.dropped,
      last_error: state.last_error?.message ?? null,
    }
    log(`queue ${rate}/s: sent ${result.sent_while_writing_per_s}/s while writing, queued peak ${queuedPeak}, dropped ${state.dropped}`)
    results.push(result)
    await service.shutdown()
    await sleep(2000)
  }
  return results
}

async function main() {
  const check = await provider().check()
  if (!check.ok) {
    log(`VictoriaLogs at ${url} does not answer: ${check.detail}`)
    process.exit(1)
  }
  const report: Record<string, unknown> = { url }
  if (!only || only.includes("write")) report.write = await write()
  if (!only || only.includes("visibility")) report.visibility = await visibility()
  if (!only || only.includes("queue")) report.queue = await queue()
  log(`report: ${saveReport("victorialogs", report)}`)
  process.exit(0)
}

void main()
