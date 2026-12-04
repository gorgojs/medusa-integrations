/**
 * Load on the writer and the queue: `getEventLogger` → `EventLogProviderService` → `ProviderQueue`
 * against a fake storage that is fast, slow, or down. Measures what the code that writes pays per
 * call, how the event loop holds up, and whether the queue keeps to `maxQueue` and the heap stays
 * flat while the storage is down.
 *
 *   node --expose-gc --import tsx scripts/load/writer.ts [--rate 10000] [--seconds 30] [--only fast,down]
 *
 * The Medusa logger is a no-op here: stdout costs the same with and without the journal and would
 * hide what the journal adds.
 */
import { monitorEventLoopDelay } from "perf_hooks"
import { setImmediate as yieldToLoop } from "timers/promises"
import { getEventLogger, GORGO_EVENT_LOG_REGISTRY } from "@gorgo/event-logger"
import EventLogProviderService from "../../src/modules/event-log/services/event-log-provider"
import { AbstractEventLogProvider } from "../../src/modules/event-log/utils/abstract-event-log-provider"
import { encodeRecords } from "../../src/lib/otlp-records"
import type { LogRecord, LogResource } from "../../src/types"
import { log, mapValues, mb, parseArgs, percentiles, round, saveReport, sleep } from "./lib"

type Mode = { latencyMs: number; fail: boolean }

/** A storage that takes `latencyMs` per batch and answers or fails. Encodes OTLP as the real one does. */
class FakeStorage extends AbstractEventLogProvider {
  static identifier = "fake"
  received = 0
  constructor(private readonly mode: Mode) {
    super({})
  }
  async export(records: LogRecord[], resource: LogResource) {
    encodeRecords(records, resource)
    if (this.mode.latencyMs) await sleep(this.mode.latencyMs)
    if (this.mode.fail) throw new Error("connect ECONNREFUSED 127.0.0.1:9428")
    this.received += records.length
  }
}

type Scenario = { name: string; journal: boolean; mode?: Mode; note: string }

const SCENARIOS: Scenario[] = [
  { name: "baseline", journal: false, note: "no journal configured: stdout only" },
  { name: "fast", journal: true, mode: { latencyMs: 0, fail: false }, note: "storage answers at once" },
  { name: "latency-5ms", journal: true, mode: { latencyMs: 5, fail: false }, note: "VictoriaLogs next to Medusa" },
  { name: "latency-50ms", journal: true, mode: { latencyMs: 50, fail: false }, note: "storage across a network" },
  { name: "latency-200ms", journal: true, mode: { latencyMs: 200, fail: false }, note: "storage struggling" },
  { name: "down", journal: true, mode: { latencyMs: 0, fail: true }, note: "connection refused at once" },
  { name: "down-timeout", journal: true, mode: { latencyMs: 5000, fail: true }, note: "every write hangs 5 s, then fails" },
]

const noopLogger = { debug() {}, info() {}, warn() {}, error() {} }

const gc = () => (globalThis as { gc?: () => void }).gc?.()

async function run(scenario: Scenario, rate: number, seconds: number, maxQueue: number) {
  delete (globalThis as Record<symbol, unknown>)[GORGO_EVENT_LOG_REGISTRY]
  let storage: FakeStorage | undefined
  let service: EventLogProviderService | undefined
  if (scenario.journal) {
    storage = new FakeStorage(scenario.mode!)
    service = new EventLogProviderService(
      [{ id: "fake", identifier: "fake", isDefault: true, provider: storage }],
      { warn: () => {} },
      { maxQueue }
    )
    service.publish()
  }
  const writer = getEventLogger({ resolve: (key: string) => (key === "logger" ? noopLogger : undefined) }, {
    integration: "load",
    instanceId: "load_1",
  })
  const log_ = writer.with({ mode: "import" })
  await writer.startRun("exchange.catalog")

  const total = rate * seconds
  const latencies = new Float64Array(total)
  const write = (i: number) => {
    const r = i % 100
    if (r < 90) {
      void log_.event("exchange.product.imported", { sku: `SKU-${i}`, product_id: `prod_${i}`, price: i % 5000, variants: 3 })
    } else if (r < 98) {
      void log_.warn(`product SKU-${i} has no price, skipped`, { event: "exchange.product.skipped", attributes: { sku: `SKU-${i}`, reason: "no_price" } })
    } else {
      void log_.error(`product SKU-${i} failed: unique constraint`, { event: "exchange.product.failed", attributes: { sku: `SKU-${i}`, error: "duplicate key value violates unique constraint" } })
    }
  }

  gc()
  const heapStart = process.memoryUsage().heapUsed
  let heapPeak = heapStart
  let queuedPeak = 0
  const loop = monitorEventLoopDelay({ resolution: 1 })
  loop.enable()
  const sampler = setInterval(() => {
    heapPeak = Math.max(heapPeak, process.memoryUsage().heapUsed)
    queuedPeak = Math.max(queuedPeak, service?.listStorages()[0]?.queued ?? 0)
  }, 100)

  const started = performance.now()
  let done = 0
  while (done < total) {
    const due = Math.min(total, Math.floor((rate * (performance.now() - started)) / 1000))
    // At most 1 ms worth of calls between yields, so the queue's timers run as they would in a server.
    const until = Math.min(due, done + Math.ceil(rate / 1000))
    while (done < until) {
      const t0 = process.hrtime.bigint()
      write(done)
      latencies[done] = Number(process.hrtime.bigint() - t0)
      done++
    }
    await yieldToLoop()
  }
  const elapsed = performance.now() - started
  await writer.finishRun()
  clearInterval(sampler)
  queuedPeak = Math.max(queuedPeak, service?.listStorages()[0]?.queued ?? 0)
  loop.disable()

  const heapEndRaw = process.memoryUsage().heapUsed
  gc()
  const heapEnd = process.memoryUsage().heapUsed
  const stateAtEnd = service?.listStorages()[0]

  // How long the queue needs to empty once writing stops, with the storage that is up.
  const drainStart = performance.now()
  if (service && !scenario.mode?.fail) {
    while ((service.listStorages()[0]?.queued ?? 0) > 0 && performance.now() - drainStart < 120_000) await sleep(10)
  }
  const drainMs = performance.now() - drainStart
  const finalState = service?.listStorages()[0]

  const callNs = percentiles(latencies)
  const report = {
    scenario: scenario.name,
    note: scenario.note,
    target_rate: rate,
    achieved_rate: Math.round((total / elapsed) * 1000),
    seconds: round(elapsed / 1000, 1),
    events: total + 2,
    call_us: mapValues(callNs, (v) => round(v / 1000, 2)),
    call_mean_us: round(latencies.reduce((a, b) => a + b, 0) / total / 1000, 3),
    event_loop_delay_ms: {
      p50: round(loop.percentile(50) / 1e6, 2),
      p99: round(loop.percentile(99) / 1e6, 2),
      max: round(loop.max / 1e6, 2),
    },
    heap_mb: { start: mb(heapStart), peak: mb(heapPeak), end_before_gc: mb(heapEndRaw), end_after_gc: mb(heapEnd) },
    queue: service
      ? {
          max_queue: maxQueue,
          queued_peak: queuedPeak,
          queued_at_end: stateAtEnd?.queued,
          sent: finalState?.sent,
          dropped: finalState?.dropped,
          received_by_storage: storage?.received,
          drain_ms: scenario.mode?.fail ? null : Math.round(drainMs),
        }
      : null,
  }
  await service?.shutdown().catch(() => {})
  return report
}

async function main() {
  const args = parseArgs()
  const rate = Number(args.rate ?? 10_000)
  const seconds = Number(args.seconds ?? 30)
  const maxQueue = Number(args["max-queue"] ?? 10_000)
  const only = args.only?.split(",")
  if (!(globalThis as { gc?: unknown }).gc) log("run with node --expose-gc for heap numbers after GC")

  const results: unknown[] = []
  for (const scenario of SCENARIOS) {
    if (only && !only.includes(scenario.name)) continue
    log(`${scenario.name}: ${rate}/s for ${seconds} s`)
    const result = await run(scenario, rate, seconds, maxQueue)
    log(
      `${scenario.name}: call p50 ${result.call_us.p50} µs, p99 ${result.call_us.p99} µs, max ${result.call_us.max} µs; ` +
        `loop p99 ${result.event_loop_delay_ms.p99} ms; heap ${result.heap_mb.start}→${result.heap_mb.peak}→${result.heap_mb.end_after_gc} MB` +
        (result.queue ? `; queued peak ${result.queue.queued_peak}, sent ${result.queue.sent}, dropped ${result.queue.dropped}, drain ${result.queue.drain_ms} ms` : "")
    )
    results.push(result)
    await sleep(1000)
  }
  const path = saveReport("writer", { rate, seconds, max_queue: maxQueue, results })
  log(`report: ${path}`)
  process.exit(0)
}

void main()
