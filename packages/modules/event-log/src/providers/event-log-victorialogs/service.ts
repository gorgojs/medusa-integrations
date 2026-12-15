import {
  AbstractEventLogProvider,
  EventLogExportRejected,
  EventLogStorageUnavailable,
} from "../../modules/event-log/utils"
import { buildCountQuery, buildFilter, buildHistogramQuery, buildPageQuery, FIELD, quoteLogsQL, rowToEvent } from "../../lib/logsql"
import { encodeRecords } from "../../lib/otlp-records"
import { pagesByCursor } from "../../lib/log-order"
import { isUlid, ulidTime } from "../../lib/ulid"
import { LOG_LEVELS } from "../../types"
import type {
  LogCheckResult,
  LogCountQuery,
  LogEvent,
  LogHistogramBucket,
  LogHistogramQuery,
  LogLevel,
  LogQuery,
  LogQueryResult,
  LogRecord,
  LogResource,
  LogStorageDescription,
} from "../../types"

export type VictoriaLogsOptions = {
  /** Base address of VictoriaLogs, e.g. `http://victorialogs:9428`. */
  url?: string
  /** Sent with every request, e.g. `{ Authorization: "Bearer …" }` for a vmauth in front. */
  headers?: Record<string, string>
  /** Per request. Default 10 s for reads, 5 s for writes. */
  timeout_ms?: number
}

type FetchLike = typeof fetch

/** Retried by the module: the storage may come back. 400, 401, 403 will fail the same way again. */
function isRetryable(status: number) {
  return status === 408 || status === 429 || status >= 500
}

/**
 * Drains a response body. undici keeps a keep-alive socket busy until its body is read, so a
 * response left unread (a write's empty answer, an error page) slowly starves the pool and later
 * requests to the same host wait for a socket until they time out.
 */
async function drain(response: Response): Promise<string> {
  try {
    return await response.text()
  } catch {
    return ""
  }
}

/**
 * Writes OTLP in protobuf to `<url>/insert/opentelemetry/v1/logs` and reads with LogsQL from
 * `<url>/select/logsql/query`. Pages are ordered by time and `gorgo.event_id` and continue from the last
 * id, so events with the same millisecond keep a stable order across pages.
 */
export class VictoriaLogsProvider<
  TOptions extends VictoriaLogsOptions = VictoriaLogsOptions,
> extends AbstractEventLogProvider<TOptions> {
  static identifier = "event-log-victorialogs"

  /** Swapped in tests. */
  fetch_: FetchLike = (input, init) => fetch(input, init)

  static validateOptions(options: Record<string, unknown> | undefined): void {
    if (!options?.url || typeof options.url !== "string") {
      throw new Error("event-log-victorialogs: `url` is required, e.g. http://victorialogs:9428")
    }
    try {
      new URL(options.url)
    } catch {
      throw new Error(`event-log-victorialogs: \`url\` is not a valid address: ${options.url}`)
    }
  }

  protected baseUrl(): string {
    return (this.options_.url ?? "").replace(/\/+$/, "")
  }

  protected insertPath(): string {
    return "/insert/opentelemetry/v1/logs"
  }

  protected selectPath(): string {
    return "/select/logsql/query"
  }

  protected headers(): Record<string, string> {
    return { ...(this.options_.headers ?? {}) }
  }

  /**
   * Sees the storage's answer to a write before the default handling, for a subclass behind a
   * gateway that says more than the status. Throw to replace the default handling.
   */
  protected onExportResponse(_response: Response, _body: string): void {}

  /** Extra resource attributes, for a subclass to add its own. */
  protected resourceExtra(): LogResource {
    return {}
  }

  async export(records: LogRecord[], resource: LogResource): Promise<void> {
    const response = await this.fetch_(this.baseUrl() + this.insertPath(), {
      method: "POST",
      headers: { ...this.headers(), "Content-Type": "application/x-protobuf" },
      body: new Uint8Array(encodeRecords(records, { ...resource, ...this.resourceExtra() })),
      signal: AbortSignal.timeout(this.options_.timeout_ms ?? 5000),
    })
    const text = await drain(response)
    this.onExportResponse(response, text)
    if (response.ok) return
    const detail = `HTTP ${response.status}${text ? `: ${text.slice(0, 200)}` : ""}`
    if (!isRetryable(response.status)) throw new EventLogExportRejected(detail)
    throw new Error(detail)
  }

  private async select(query: string, start?: Date, end?: Date): Promise<Record<string, string>[]> {
    const body = new URLSearchParams({ query })
    if (start && !Number.isNaN(start.getTime())) body.set("start", start.toISOString())
    if (end && !Number.isNaN(end.getTime())) body.set("end", end.toISOString())

    let response: Response
    try {
      response = await this.fetch_(this.baseUrl() + this.selectPath(), {
        method: "POST",
        headers: { ...this.headers(), "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: AbortSignal.timeout(this.options_.timeout_ms ?? 10_000),
      })
    } catch (error) {
      throw new EventLogStorageUnavailable(`VictoriaLogs did not answer: ${(error as Error).message}`)
    }
    const text = await drain(response)
    if (!response.ok) {
      throw new EventLogStorageUnavailable(
        `VictoriaLogs answered HTTP ${response.status}`,
        response.status >= 500 ? "unreachable" : "rejected"
      )
    }
    const rows: Record<string, string>[] = []
    for (const line of text.split("\n")) {
      if (!line.trim()) continue
      try {
        rows.push(JSON.parse(line))
      } catch {
        // A truncated last line is skipped rather than failing the page.
      }
    }
    return rows
  }

  async query(query: LogQuery): Promise<LogQueryResult> {
    // The cursor is an id, and the id holds its time: nothing newer than it needs to be scanned.
    const cursorTime = query.cursor && isUlid(query.cursor) && pagesByCursor(query) ? ulidTime(query.cursor) : undefined
    const end =
      cursorTime !== undefined
        ? new Date(Math.min(cursorTime + 1, query.to?.getTime() ?? Number.POSITIVE_INFINITY))
        : query.to
    const rows = await this.select(buildPageQuery(query), query.from, end)
    const events = rows.map(rowToEvent)
    if (events.length > query.limit) {
      const page = events.slice(0, query.limit)
      return { events: page, next: page[page.length - 1].id }
    }
    return { events }
  }

  async count(query: LogCountQuery): Promise<number> {
    const rows = await this.select(buildCountQuery(query), query.from, query.to)
    const total = Number(rows[0]?.total ?? 0)
    return Number.isFinite(total) ? total : 0
  }

  async histogram(query: LogHistogramQuery): Promise<LogHistogramBucket[]> {
    const rows = await this.select(buildHistogramQuery(query), query.from, query.to)
    const buckets = new Map<string, LogHistogramBucket>()
    for (const row of rows) {
      const level = row[FIELD.level] as LogLevel
      const n = Number(row.n)
      if (!row._time || !LOG_LEVELS.includes(level) || !Number.isFinite(n)) continue
      const time = new Date(row._time).toISOString()
      const bucket = buckets.get(time) ?? { time, counts: {} }
      bucket.counts[level] = (bucket.counts[level] ?? 0) + n
      buckets.set(time, bucket)
    }
    return [...buckets.values()].sort((a, b) => (a.time < b.time ? -1 : 1))
  }

  /** The address without a user, a password or a query, which may hold a key. */
  describe(): LogStorageDescription {
    try {
      const url = new URL(this.baseUrl())
      return { address: `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "")}` }
    } catch {
      return {}
    }
  }

  async get(id: string): Promise<LogEvent | null> {
    if (!isUlid(id)) return null
    const time = ulidTime(id)!
    // The id says when the event happened; a minute around it covers clock skew between writers.
    const rows = await this.select(
      `${quoteLogsQL(FIELD.id)}:=${quoteLogsQL(id)} | limit 1`,
      new Date(time - 60_000),
      new Date(time + 60_000)
    )
    return rows.length ? rowToEvent(rows[0]) : null
  }

  async check(): Promise<LogCheckResult> {
    try {
      await this.select(`${buildFilter({})} | limit 1`, new Date(Date.now() - 5 * 60_000))
      return { ok: true }
    } catch (error) {
      return { ok: false, detail: (error as Error).message }
    }
  }
}
