import { describe, expect, it, jest } from "@jest/globals"
import { AbstractEventLogProvider, EventLogExportRejected } from "../abstract-event-log-provider"
import { ProviderQueue, type QueueOptions } from "../queue"
import type { LogRecord } from "../../../../types"

const record = (n: number): LogRecord => ({
  id: String(n).padStart(26, "0"),
  time: n,
  level: "info",
  name: "test.written",
  message: `#${n}`,
  source: "app",
  instanceId: null,
  runId: null,
  status: null,
  durationMs: null,
  attributes: {},
})

const numbers = (records: LogRecord[]) => records.map((r) => r.time)

/** Answers each `export` only when the test says so. */
class Manual extends AbstractEventLogProvider {
  static identifier = "manual"
  batches: LogRecord[][] = []
  pending: { resolve: () => void; reject: (e: Error) => void }[] = []
  export(records: LogRecord[]) {
    this.batches.push(records)
    return new Promise<void>((resolve, reject) => this.pending.push({ resolve, reject }))
  }
  answer(error?: Error) {
    const next = this.pending.shift()!
    if (error) next.reject(error)
    else next.resolve()
  }
}

const queue = (provider: AbstractEventLogProvider, options: QueueOptions = {}) =>
  new ProviderQueue("q", provider, () => ({}), { warn: jest.fn() }, options)

/** Lets the promise callbacks of the queue run. */
const settle = () => new Promise((resolve) => setImmediate(resolve))

describe("ProviderQueue", () => {
  it("sends a backlog in batches up to maxBatchSize, one request at a time", async () => {
    const provider = new Manual({})
    const q = queue(provider, { batchSize: 10, maxBatchSize: 50 })
    for (let i = 0; i < 120; i++) q.push(record(i))
    const flushed = q.flush()
    await settle()
    expect(provider.batches.map((b) => b.length)).toEqual([50])
    provider.answer()
    await settle()
    provider.answer()
    await settle()
    provider.answer()
    await flushed
    expect(provider.batches.map((b) => b.length)).toEqual([50, 50, 20])
    expect(numbers(provider.batches.flat())).toEqual(Array.from({ length: 120 }, (_, i) => i))
    expect(q.state).toMatchObject({ queued: 0, sent: 120, dropped: 0 })
  })

  it("keeps the batch in flight when the queue overflows meanwhile, and drops the oldest waiting", async () => {
    const provider = new Manual({})
    const q = queue(provider, { batchSize: 5, maxBatchSize: 5, maxQueue: 10 })
    for (let i = 0; i < 5; i++) q.push(record(i))
    const flushed = q.flush()
    await settle()
    expect(numbers(provider.batches[0])).toEqual([0, 1, 2, 3, 4])

    // While 0–4 are in flight, 15 more arrive: 5–9 are the oldest waiting and are dropped.
    for (let i = 5; i < 20; i++) q.push(record(i))
    expect(q.state).toMatchObject({ queued: 15, dropped: 5 })

    provider.answer()
    await settle()
    provider.answer()
    await settle()
    provider.answer()
    await flushed
    expect(numbers(provider.batches.flat())).toEqual([0, 1, 2, 3, 4, ...Array.from({ length: 10 }, (_, i) => 10 + i)])
    expect(q.state).toMatchObject({ queued: 0, sent: 15, dropped: 5 })
  })

  it("puts a failed batch back in front and sends it again in order", async () => {
    jest.useFakeTimers()
    try {
      const provider = new Manual({})
      const q = queue(provider, { batchSize: 3, maxBatchSize: 3 })
      for (let i = 0; i < 5; i++) q.push(record(i))
      await jest.advanceTimersByTimeAsync(0)
      provider.answer(new Error("ECONNREFUSED"))
      await jest.advanceTimersByTimeAsync(0)
      expect(q.state).toMatchObject({ queued: 5, sent: 0, dropped: 0 })

      // The backoff, not the next write, decides when to try again.
      q.push(record(5))
      await jest.advanceTimersByTimeAsync(999)
      expect(provider.batches).toHaveLength(1)
      await jest.advanceTimersByTimeAsync(1)
      expect(numbers(provider.batches[1])).toEqual([0, 1, 2])
      provider.answer()
      await jest.advanceTimersByTimeAsync(0)
      expect(numbers(provider.batches[2])).toEqual([3, 4, 5])
      provider.answer()
      await jest.advanceTimersByTimeAsync(0)
      expect(q.state).toMatchObject({ queued: 0, sent: 6, dropped: 0 })
    } finally {
      jest.useRealTimers()
    }
  })

  it("drops a batch after maxRetries, and one the storage rejects at once", async () => {
    const provider = new Manual({})
    const q = queue(provider, { batchSize: 2, maxBatchSize: 2, maxRetries: 1 })
    for (let i = 0; i < 4; i++) q.push(record(i))

    let flushed = q.flush()
    await settle()
    provider.answer(new Error("down"))
    await flushed
    expect(q.state).toMatchObject({ queued: 4, dropped: 0 })

    flushed = q.flush()
    await settle()
    provider.answer(new Error("down"))
    await settle()
    // Retries spent: 0–1 dropped, and the flush goes on with 2–3, which the storage refuses for good.
    provider.answer(new EventLogExportRejected("HTTP 400"))
    await flushed
    expect(q.state).toMatchObject({ queued: 0, sent: 0, dropped: 4 })
  })

  it("keeps maxQueue while the storage is down and the writes go on", async () => {
    jest.useFakeTimers()
    try {
      const provider = new Manual({})
      const q = queue(provider, { maxQueue: 1000, maxBatchSize: 100 })
      for (let i = 0; i < 50_000; i++) {
        q.push(record(i))
        if (i % 1000 === 0) {
          await jest.advanceTimersByTimeAsync(0)
          while (provider.pending.length) provider.answer(new Error("down"))
        }
      }
      expect(q.state.queued).toBeLessThanOrEqual(1100)
      expect(q.state.queued + q.state.dropped).toBe(50_000)
    } finally {
      jest.useRealTimers()
    }
  })
})
