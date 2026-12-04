import type { LogRecord, LogResource } from "../../../types"
import { EventLogExportRejected, type AbstractEventLogProvider } from "./abstract-event-log-provider"

export type QueueOptions = {
  /** Records that make a batch worth sending at once instead of waiting for `flushIntervalMs`. */
  batchSize?: number
  /**
   * Most records in one request. A backlog leaves in batches this big, so a storage that takes
   * 50 ms per request still takes 20 000 events a second.
   */
  maxBatchSize?: number
  flushIntervalMs?: number
  /**
   * Records kept while the storage is unreachable or slower than the writers; the oldest are dropped
   * past it. The batch in flight, up to `maxBatchSize`, is on top of it.
   */
  maxQueue?: number
  /** Failed attempts on one batch before it is dropped. */
  maxRetries?: number
}

export type QueueLogger = { warn: (message: string) => void }

export type QueueState = {
  /** Waiting, and in flight. */
  queued: number
  sent: number
  dropped: number
  lastSuccessAt: Date | null
  lastError: { at: Date; message: string } | null
}

/**
 * Records in order with a moving head: taking from the front and dropping the oldest cost nothing
 * per record, where `Array.splice(0, n)` would move the whole buffer on every write once it is full.
 */
class RecordBuffer {
  private items: LogRecord[] = []
  private head = 0

  get length() {
    return this.items.length - this.head
  }

  push(record: LogRecord) {
    this.items.push(record)
  }

  /** Removes and returns up to `n` of the oldest. */
  take(n: number): LogRecord[] {
    const taken = this.items.slice(this.head, this.head + n)
    this.skip(taken.length)
    return taken
  }

  /** Drops up to `n` of the oldest. */
  skip(n: number) {
    this.head += Math.min(n, this.length)
    // Compact now and then, not on every call: the array is copied once per half of it consumed.
    if (this.head > 1024 && this.head * 2 > this.items.length) {
      this.items = this.items.slice(this.head)
      this.head = 0
    }
  }

  /** Puts records back in front, oldest first, as they were taken. */
  restore(records: LogRecord[]) {
    if (!records.length) return
    if (this.head >= records.length) {
      this.head -= records.length
      for (let i = 0; i < records.length; i++) this.items[this.head + i] = records[i]
    } else {
      this.items = records.concat(this.items.slice(this.head))
      this.head = 0
    }
  }
}

/**
 * One provider's outbox. `push` only buffers; batches leave in the background, one request at a
 * time: from `batchSize` records at once, or what there is every `flushIntervalMs`, and up to
 * `maxBatchSize` records per request while there is a backlog. A failed batch is retried with backoff.
 * Nothing here throws to the caller: a journal that cannot be written is never a reason to fail the
 * work it describes. Each provider has its own queue, so a storage that is down never holds back
 * the others.
 */
export class ProviderQueue {
  private readonly buffer = new RecordBuffer()
  /** The batch being sent. Out of the buffer, so dropping the oldest never touches it. */
  private inFlight = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  /** When the timer fires; a later wish to send sooner replaces it, a later one is ignored. */
  private timerAt = 0
  private sending: Promise<void> | undefined
  private failures = 0
  private warned = new Set<string>()
  readonly state: QueueState = { queued: 0, sent: 0, dropped: 0, lastSuccessAt: null, lastError: null }

  constructor(
    readonly id: string,
    private readonly provider: AbstractEventLogProvider,
    private readonly resource: () => LogResource,
    private readonly logger: QueueLogger | undefined,
    private readonly options: QueueOptions = {}
  ) {}

  push(record: LogRecord): void {
    try {
      this.buffer.push(record)
      this.trim()
      this.updateQueued()
      // A batch in flight schedules the next one when it ends; until then there is nothing to do.
      if (this.sending) return
      // While the storage is failing, the backoff decides when to try again, not a full batch.
      if (this.buffer.length >= this.batchSize() && !this.failures) this.schedule(0)
      else this.schedule(this.failures ? this.backoff() : (this.options.flushIntervalMs ?? 2000))
    } catch {
      return
    }
  }

  /** Sends everything queued now. Resolves once the queue is empty or the storage gave up on it. */
  async flush(): Promise<void> {
    try {
      this.clearTimer()
      // Wait for the batch already in flight before judging progress.
      if (this.sending) await this.sending
      while (this.buffer.length) {
        const failuresBefore = this.failures
        await this.send()
        // A retryable failure keeps the batch; stop instead of spinning against a storage that is down.
        if (this.failures > failuresBefore) break
      }
    } catch {
      return
    }
  }

  async shutdown(): Promise<void> {
    await this.flush()
    this.clearTimer()
    try {
      await this.provider.shutdown?.()
    } catch {
      return
    }
  }

  private batchSize() {
    return this.options.batchSize ?? 100
  }

  private maxBatchSize() {
    return Math.max(this.batchSize(), this.options.maxBatchSize ?? 1000)
  }

  private updateQueued() {
    this.state.queued = this.buffer.length + this.inFlight
  }

  private trim() {
    const max = this.options.maxQueue ?? 10_000
    const over = this.buffer.length - max
    if (over <= 0) return
    this.buffer.skip(over)
    this.state.dropped += over
    this.warnOnce("overflow", `queue is full; dropped the oldest events (${this.state.dropped} so far)`)
  }

  private schedule(delayMs: number) {
    const at = Date.now() + delayMs
    if (this.timer && this.timerAt <= at) return
    this.clearTimer()
    this.timerAt = at
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.send()
    }, delayMs)
    this.timer.unref?.()
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
  }

  private backoff() {
    return Math.min(60_000, 1000 * 2 ** Math.max(0, this.failures - 1))
  }

  /** One batch at a time; concurrent callers share the request in flight. The next one is scheduled when it ends. */
  private send(): Promise<void> {
    this.sending ??= this.sendBatch().finally(() => {
      this.sending = undefined
      if (!this.buffer.length) return
      if (this.failures) this.schedule(this.backoff())
      else if (this.buffer.length >= this.batchSize()) this.schedule(0)
      else this.schedule(this.options.flushIntervalMs ?? 2000)
    })
    return this.sending
  }

  private async sendBatch(): Promise<void> {
    const batch = this.buffer.take(this.maxBatchSize())
    if (!batch.length) return
    this.inFlight = batch.length
    try {
      await this.exportBatch(batch)
    } finally {
      this.inFlight = 0
      this.updateQueued()
    }
  }

  private async exportBatch(batch: LogRecord[]): Promise<void> {
    let resource: LogResource = {}
    try {
      resource = this.resource()
    } catch {
      // A broken resource getter still sends the batch.
    }

    try {
      await this.provider.export(batch, resource)
      this.state.sent += batch.length
      this.state.lastSuccessAt = new Date()
      this.failures = 0
      return
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.state.lastError = { at: new Date(), message }
      if (error instanceof EventLogExportRejected) {
        this.state.dropped += batch.length
        this.failures = 0
        this.warnOnce(`rejected:${message}`, `storage rejected events: ${message}`)
        return
      }
    }

    this.failures += 1
    if (this.failures > (this.options.maxRetries ?? 5)) {
      this.state.dropped += batch.length
      this.failures = 0
      this.warnOnce("unreachable", "storage is unreachable; dropping events until it answers")
      return
    }
    // Back in front for the next attempt, and the oldest dropped if that overfills the queue.
    this.buffer.restore(batch)
    this.trim()
  }

  private warnOnce(key: string, message: string) {
    if (this.warned.has(key)) return
    this.warned.add(key)
    try {
      this.logger?.warn(`[gorgo-event-log] ${this.id}: ${message}`)
    } catch {
      return
    }
  }
}
