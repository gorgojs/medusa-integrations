import { AbstractEventLogProvider, recordToEvent } from "../../modules/event-log/utils"
import { compareRecords, pagesByCursor } from "../../lib/log-order"
import { recordMatches } from "../../lib/record-matches"
import type {
  LogCheckResult,
  LogCountQuery,
  LogEvent,
  LogHistogramBucket,
  LogHistogramQuery,
  LogQuery,
  LogQueryResult,
  LogRecord,
  LogStorageDescription,
} from "../../types"

export { recordMatches }

export type LocalEventLogOptions = {
  /** How many of the latest events are kept. Default 5000. */
  max_events?: number
}

type Logger = { warn: (message: string) => void }

const PRODUCTION_DETAIL =
  "The journal lives in this process's memory: it is lost on restart, and with separate server and worker processes Admin only sees one of them."

/**
 * The journal in this process's memory: the latest `max_events` events, readable from Admin with the
 * same filters as a real storage. For development and tests. In production it is useless by design,
 * so it says so once in stdout and Admin shows a banner.
 */
export class LocalEventLogProvider extends AbstractEventLogProvider<LocalEventLogOptions> {
  static identifier = "event-log-local"

  private records: LogRecord[] = []
  private readonly max: number
  private readonly production: boolean

  constructor(cradle: { logger?: Logger } & Record<string, unknown>, options?: LocalEventLogOptions) {
    super(cradle, options)
    this.max = Math.max(1, Math.floor(options?.max_events ?? 5000))
    this.production = process.env.NODE_ENV === "production"
    if (this.production) {
      try {
        cradle.logger?.warn(`[gorgo-event-log] event-log-local in production. ${PRODUCTION_DETAIL}`)
      } catch {
        // A logger that cannot log is no reason to refuse the provider.
      }
    }
  }

  static validateOptions(options: Record<string, unknown> | undefined): void {
    const max = options?.max_events
    if (max !== undefined && (typeof max !== "number" || !Number.isFinite(max) || max < 1)) {
      throw new Error("event-log-local: `max_events` must be a positive number")
    }
  }

  enabled(): LogCheckResult {
    return this.production ? { ok: true, detail: PRODUCTION_DETAIL } : { ok: true }
  }

  async export(records: LogRecord[]): Promise<void> {
    this.records.push(...records)
    // Ids sort the way events happened; a batch from a retry may arrive late.
    this.records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    if (this.records.length > this.max) this.records.splice(0, this.records.length - this.max)
  }

  async query(query: LogQuery): Promise<LogQueryResult> {
    if (!pagesByCursor(query)) {
      const matched = this.records.filter((record) => recordMatches(record, query)).sort(compareRecords(query.order))
      const start = Math.max(0, Math.floor(query.offset ?? 0))
      const events = matched.slice(start, start + query.limit).map(recordToEvent)
      const more = matched.length > start + query.limit
      return more && events.length ? { events, next: events[events.length - 1].id } : { events }
    }
    const events: LogEvent[] = []
    let next: string | undefined
    for (let i = this.records.length - 1; i >= 0; i--) {
      const record = this.records[i]
      if (!recordMatches(record, query)) continue
      if (events.length === query.limit) {
        next = events[events.length - 1].id
        break
      }
      events.push(recordToEvent(record))
    }
    return next ? { events, next } : { events }
  }

  async count(query: LogCountQuery): Promise<number> {
    let n = 0
    for (const record of this.records) if (recordMatches(record, query)) n += 1
    return n
  }

  async histogram(query: LogHistogramQuery): Promise<LogHistogramBucket[]> {
    const step = Math.max(1000, Math.floor(query.stepMs))
    const buckets = new Map<number, LogHistogramBucket>()
    for (const record of this.records) {
      if (!recordMatches(record, query)) continue
      const start = Math.floor(record.time / step) * step
      const bucket = buckets.get(start) ?? { time: new Date(start).toISOString(), counts: {} }
      bucket.counts[record.level] = (bucket.counts[record.level] ?? 0) + 1
      buckets.set(start, bucket)
    }
    return [...buckets.entries()].sort(([a], [b]) => a - b).map(([, bucket]) => bucket)
  }

  describe(): LogStorageDescription {
    return { kept: this.records.length, capacity: this.max }
  }

  async get(id: string): Promise<LogEvent | null> {
    const record = this.records.find((r) => r.id === id)
    return record ? recordToEvent(record) : null
  }

  async check(): Promise<LogCheckResult> {
    return { ok: true, detail: `${this.records.length} of ${this.max} events kept in memory` }
  }
}
