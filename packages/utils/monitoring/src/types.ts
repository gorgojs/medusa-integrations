export type LogLevel = "error" | "warn" | "info" | "debug"

export type LogEntry = {
  /** Where the entry was caught. */
  source: "logger" | "http" | "console" | "process"
  level: string
  message?: unknown
  stack?: unknown
  cause?: unknown
  /** The same as `req.requestId` in Medusa. Subscribers and scheduled jobs have none. */
  request_id?: string
  [key: string]: unknown
}

export type MonitoringOptions = {
  /** Address of the service. `GORGO_MONITOR_URL` by default. */
  url?: string
  /** Secret key of the backend. `GORGO_MONITOR_KEY` by default. */
  key?: string
  /**
   * The lowest level sent from the Medusa logger and `console`. `GORGO_MONITOR_LEVEL` by default,
   * then `info`. Entries with a stack and process crashes are sent at any level: with Redis, Medusa
   * logs a failed subscriber as `warn`. What the store prints does not change.
   */
  level?: LogLevel
  /**
   * Which HTTP requests are sent: every one, only those answered with 4xx and 5xx or aborted, or
   * none. `GORGO_MONITOR_REQUESTS` by default, then `all`.
   */
  requests?: "all" | "errors" | "none"
  /** The last look at an entry: return it, changed or not, or `null` to drop it. */
  beforeSend?: (entry: LogEntry) => LogEntry | null
}
