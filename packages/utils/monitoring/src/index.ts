import { logger } from "@medusajs/framework/logger"
import { collect } from "./collect"
import { createOutbox } from "./outbox"
import type { LogLevel, MonitoringOptions } from "./types"

export type { LogEntry, LogLevel, MonitoringOptions } from "./types"

const LEVELS = ["error", "warn", "info", "debug"] as const
const REQUESTS = ["all", "errors", "none"] as const

let registered = false

/**
 * Call it from `register()` in `instrumentation.ts`: Medusa runs that once at start, before it takes
 * requests. Collects nothing until both the address and the key are set.
 */
export function registerMonitoring(options: MonitoringOptions = {}): void {
  const url = (options.url ?? process.env.GORGO_MONITOR_URL)?.replace(/\/$/, "")
  const key = options.key ?? process.env.GORGO_MONITOR_KEY
  if (registered || !url || !key) return

  // Private in Medusa's logger, so a new version of Medusa may drop it. The store has to start anyway
  if (typeof (logger as any).loggerInstance_?.add !== "function") {
    logger.warn("Gorgo Monitoring is off: it does not support the logger of this Medusa version")
    return
  }

  registered = true
  const outbox = createOutbox(url, key)
  collect(logger, outbox.enqueue, {
    level: oneOf("level", LEVELS, options.level ?? process.env.GORGO_MONITOR_LEVEL, "info") as LogLevel,
    requests: oneOf("requests", REQUESTS, options.requests ?? process.env.GORGO_MONITOR_REQUESTS, "all"),
    beforeSend: options.beforeSend,
  })
  outbox.flushOnShutdown()
}

/** A typo in a variable must not stop the store, nor go unnoticed. */
function oneOf<T extends string>(name: string, allowed: readonly T[], value: string | undefined, fallback: T): T {
  if (!value) return fallback
  if ((allowed as readonly string[]).includes(value)) return value as T
  logger.warn(`Gorgo Monitoring: unknown ${name} "${value}", using "${fallback}". Allowed: ${allowed.join(", ")}`)
  return fallback
}
