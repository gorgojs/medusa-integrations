import { AsyncLocalStorage } from "node:async_hooks"
import { subscribe } from "node:diagnostics_channel"
import { format } from "node:util"
import Transport from "winston-transport"
import type { LogEntry, MonitoringOptions } from "./types"

type CollectOptions = Required<Pick<MonitoringOptions, "level" | "requests">> & Pick<MonitoringOptions, "beforeSend">

const RANK: Record<string, number> = { error: 0, warn: 1, info: 2, http: 2 }
const DEBUG_RANK = 3

const currentRequest = new AsyncLocalStorage<{ request: any }>()
const reported = new WeakSet<Error>()

export function collect(logger: any, enqueue: (entry: LogEntry) => void, options: CollectOptions): void {
  const limit = RANK[options.level] ?? DEBUG_RANK
  const passes = ({ level, stack }: LogEntry) => Boolean(stack) || (RANK[level] ?? DEBUG_RANK) <= limit

  const send = (entry: LogEntry) => {
    let result: LogEntry | null = {
      ...entry,
      request_id: entry.request_id ?? currentRequest.getStore()?.request.requestId,
    }
    if (options.beforeSend) {
      try {
        result = options.beforeSend(result)
      } catch {
        // The filter may be there to hide something, so an entry it failed on is not sent
        return
      }
    }
    if (result) enqueue(result)
  }

  // 1. The Medusa logger: one more transport next to its own
  class GorgoTransport extends Transport {
    log(info: any, done: () => void) {
      const entry: LogEntry = {
        source: "logger",
        level: info.level,
        message: info.message,
        stack: info.stack,
        cause: info.cause,
      }
      // In development the HTTP line goes through the logger too, part 2 already collects it
      if (info.level !== "http" && passes(entry)) send(entry)
      done()
    }
  }
  // Its own level, so that LOG_LEVEL decides only what the store prints
  logger.loggerInstance_.add(new GorgoTransport({ level: "silly" }))

  // 2. HTTP requests: the channel where Node itself reports every incoming request
  subscribe("http.server.request.start", (event: any) => {
    const { request, response } = event
    const started = performance.now()
    // Needed with `requests: "none"` too: this is where request_id of the logs comes from
    currentRequest.enterWith({ request })
    if (options.requests === "none") return
    response.once("close", () => {
      const path = (request.originalUrl ?? request.url).split("?")[0]
      if (path === "/health") return
      const aborted = !response.writableFinished
      if (options.requests === "errors" && response.statusCode < 400 && !aborted) return
      send({
        source: "http",
        level: response.statusCode >= 500 ? "error" : "info",
        method: request.method,
        route: request.route?.path,
        path,
        status: response.statusCode,
        aborted,
        duration_ms: Math.round(performance.now() - started),
        request_id: request.requestId,
      })
    })
  })

  // 3. console.*: the original output stays, a copy is sent
  let busy = false
  for (const method of ["debug", "log", "info", "warn", "error"] as const) {
    const original = console[method]
    console[method] = (...args: unknown[]) => {
      original.apply(console, args)
      // busy guards against a loop, reported against doubles: Medusa prints crashes with console.log
      if (busy || args.some((arg) => arg instanceof Error && reported.has(arg))) return
      busy = true
      try {
        const error = args.find((arg): arg is Error => arg instanceof Error)
        const entry: LogEntry = {
          source: "console",
          level: method === "log" ? "info" : method,
          // The stack has a field of its own
          message: format(...args.map((arg) => (arg instanceof Error ? arg.message : arg))),
          stack: error?.stack,
          cause: (error as { cause?: unknown } | undefined)?.cause,
        }
        if (passes(entry)) send(entry)
      } finally {
        busy = false
      }
    }
  }

  // 4. Process crashes: only observed, the behavior of the process does not change
  const onCrash = (error: unknown) => {
    if (error instanceof Error) reported.add(error)
    send({
      source: "process",
      level: "error",
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
  }
  process.on("uncaughtExceptionMonitor", onCrash)
  // A handler of ours alone would cancel the crash Node does by default, so only join existing ones
  if (process.listenerCount("unhandledRejection") > 0) {
    process.prependListener("unhandledRejection", onCrash)
  }
}
