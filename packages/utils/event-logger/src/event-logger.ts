import type { EventAttributes, EventCatalog } from "./catalog"
import { formatEventSource, type EventSource } from "./source"
import {
  GORGO_EVENT_LOG_REGISTRY,
  type EventPackage,
  type EventSourceMeta,
  type EventTranslations,
  type GorgoEventLogRegistry,
  type LogLevel,
  type LogRunStatus,
} from "./types"
import { ulid } from "./ulid"

/** Anything with `resolve`: a MedusaContainer, a request scope, a workflow container. */
/**
 * Where the writer finds `logger` and the journal: a container with `resolve` (a MedusaContainer, a
 * request scope, a workflow container), or the cradle Medusa hands a payment or fulfillment
 * provider's constructor, an object whose properties are the registrations.
 */
export type ContainerLike = { resolve: (key: string, opts?: { allowUnregistered?: boolean }) => any } | Record<string, any>

type StdoutLogger = Partial<Record<LogLevel, (message: string) => void>>

export type EventLoggerOptions<C extends EventCatalog = EventCatalog> = EventSource & {
  /** The source's catalog. Types `event()` and is registered for Admin. */
  events?: C
  /**
   * The source's name in Admin, e.g. "Yandex Feed", or an i18n key of it from `translations`. An
   * integration is named by its descriptor instead.
   */
  label?: string
  /**
   * Translations of the catalog's keys, for readers outside Admin such as Gorgo's cloud. Admin
   * keeps using its own bundle.
   */
  translations?: EventTranslations
  /** The package the source ships in, usually `packageInfo(__dirname)`. */
  package?: EventPackage
  /** For a provider with several instances: which one. */
  instanceId?: string | null
  /**
   * Continue a run started elsewhere, e.g. in an earlier request of the same session: the object
   * `startRun` returned. The writer counts problems on this very object, so keep it where the next
   * request finds it.
   */
  run?: EventRun | null
  /** stdout prefix. Defaults to `[<source>]`. */
  prefix?: string
}

export type EventLogDetails = {
  /** Event name, `<area>.<action>` in the past tense. An `info` without one stays in stdout. */
  event?: string
  attributes?: Record<string, unknown>
}

/** A run: events grouped under one `run_id`, from `<name>.started` to `<name>.finished`. */
export type EventRun = {
  id: string
  name: string
  startedAt: Date
  /** `warn` and `error` written while the run was open. `finishRun` without a status reads it. */
  problems: number
}

/** Names `event()` takes: the catalog's, or any string without one. */
type EventName<C extends EventCatalog> = string extends keyof C ? string : keyof C & string

export type EventLogger<C extends EventCatalog = EventCatalog> = {
  /** stdout; also the journal, which keeps it only where `medusa-config.ts` turned `debug` on. */
  debug: (message: string, details?: EventLogDetails) => Promise<void>
  /** stdout; also the journal when `details.event` is set. */
  info: (message: string, details?: EventLogDetails) => Promise<void>
  /** stdout and the journal. */
  warn: (message: string, details?: EventLogDetails) => Promise<void>
  error: (message: string, details?: EventLogDetails) => Promise<void>
  /** A named event; `message` defaults to the name, `level` to `info`. */
  event: <N extends EventName<C>>(
    name: N,
    attributes?: EventAttributes<C[N]>,
    opts?: { level?: LogLevel; message?: string }
  ) => Promise<void>
  /** Opens a run: a new run id and a `<name>.started` event. Returns the run to persist if it spans requests. */
  startRun: (name: string, attributes?: Record<string, unknown>, opts?: { message?: string }) => Promise<EventRun>
  /**
   * Closes the current run with `<name>.finished`, its status, duration and `problems`. Without a
   * status, a run with problems is `partial` and one without is `succeeded`.
   */
  finishRun: (status?: LogRunStatus, attributes?: Record<string, unknown>, opts?: { message?: string }) => Promise<void>
  /**
   * A run around `fn`: opens it, closes it as `succeeded` or `partial` when `fn` returns, and as
   * `failed` with the error when it throws, then throws it on. For work done within one call, e.g.
   * creating a shipment. One run at a time per writer: for parallel work take a writer each.
   */
  group: <T>(name: string, fn: (log: EventLogger<C>) => Promise<T>, attributes?: Record<string, unknown>) => Promise<T>
  /** The same lines to stdout only, for what already went to the journal as an event. */
  stdout: Record<LogLevel, (message: string) => void>
  /**
   * The same writer, adding `attributes` to every event it writes, e.g. `log.with({ mode: "import" })`.
   * Attributes given to a call win over these. The run is shared with the writer it came from.
   */
  with: (attributes: Record<string, unknown>) => EventLogger<C>
  /** The run in progress, or `null`. */
  readonly currentRun: EventRun | null
}

/** Name of an event written by `warn` or `error` without an event name. */
export const LOG_WRITTEN_EVENT = "log.written"

const FINISH_LEVEL: Record<LogRunStatus, LogLevel> = { succeeded: "info", partial: "warn", failed: "error" }

/** A cradle throws for any name nobody registered, `resolve` included. */
function hasResolve(container: ContainerLike): container is { resolve: (key: string, opts?: { allowUnregistered?: boolean }) => any } {
  try {
    return typeof container.resolve === "function"
  } catch {
    return false
  }
}

function safeResolve<T>(container: ContainerLike, key: string): T | undefined {
  try {
    return (hasResolve(container) ? container.resolve(key, { allowUnregistered: true }) : (container as Record<string, any>)[key]) ?? undefined
  } catch {
    return undefined
  }
}

/** What the writer tells the journal about its source besides the catalog; `undefined` when nothing. */
function sourceMeta(options: EventLoggerOptions<any>): EventSourceMeta | undefined {
  const meta: EventSourceMeta = {}
  if (options.label) meta.label = options.label
  if (options.translations) meta.translations = options.translations
  if (options.package) meta.package = options.package
  return Object.keys(meta).length ? meta : undefined
}

/**
 * The journal this process writes to: the module in the container if the caller can see it, else
 * the one `@gorgo/medusa-event-log` published for the process (modules are isolated, so a provider's
 * container never sees `gorgoEventLog`). `undefined` when the plugin is not configured.
 */
export function findJournal(container: ContainerLike): Pick<GorgoEventLogRegistry, "emit" | "registerCatalog"> | undefined {
  const own = safeResolve<Partial<GorgoEventLogRegistry>>(container, "gorgoEventLog")
  if (typeof own?.emit === "function") return own as GorgoEventLogRegistry
  const global = (globalThis as Record<symbol, unknown>)[GORGO_EVENT_LOG_REGISTRY] as Partial<GorgoEventLogRegistry> | undefined
  return typeof global?.emit === "function" ? (global as GorgoEventLogRegistry) : undefined
}

let hintShown = false
const badSources = new Set<string>()

/** The source string; a malformed one is written as `app`, with one warning per malformed value. */
export function sourceOf(options: EventSource, logger: StdoutLogger | undefined): string {
  const source = formatEventSource(options)
  if (source) return source
  const given = JSON.stringify(
    Object.fromEntries(Object.entries(options).filter(([key]) => key === "integration" || key === "plugin" || key === "app"))
  )
  if (!badSources.has(given)) {
    badSources.add(given)
    try {
      logger?.warn?.(
        `[gorgo-event-log] ${given} is not a source the journal knows, its events are written as "app". Use { integration: "<identifier>" }, { plugin: "<package name>" } or { app: true }`
      )
    } catch {
      // A logger that cannot log is no reason to fail the caller.
    }
  }
  return "app"
}

/** The run of a writer and of every writer `with` made from it. */
type RunState = { run: EventRun | null }

/**
 * The one way a plugin, an integration or the store's code writes the journal. Every call goes to the
 * Medusa logger as before; named events and every `warn` and `error` also go to the journal, and
 * `debug` goes there for the journal to keep or drop. Writing only queues, never waits for the
 * network and never throws: a journal that cannot be written is never a reason to fail the work it
 * describes. Without `@gorgo/medusa-event-log` configured only stdout is written, and one line says
 * how to turn the journal on.
 */
export function getEventLogger<C extends EventCatalog = EventCatalog>(
  container: ContainerLike,
  options: EventLoggerOptions<C>
): EventLogger<C> {
  const logger = safeResolve<StdoutLogger>(container, "logger")
  // Looked up again until found: a provider is built while the modules load, maybe before the
  // journal publishes itself, and keeps its writer for the life of the process.
  let journal: ReturnType<typeof findJournal>
  let catalogSent = false

  const source = sourceOf(options, logger)
  const prefix = options.prefix ?? `[${source}]`

  const currentJournal = () => {
    journal ??= findJournal(container)
    if (journal && !catalogSent && (options.events || options.label || options.translations)) {
      catalogSent = true
      try {
        journal.registerCatalog(source, options.events ?? {}, sourceMeta(options))
      } catch {
        // A catalog the journal refuses still leaves the writer working.
      }
    }
    return journal
  }
  currentJournal()

  const state: RunState = { run: options.run ?? null }

  const stdout = (level: LogLevel, message: string) => {
    try {
      logger?.[level]?.(`${prefix} ${message}`)
    } catch {
      // A logger that cannot log is no reason to fail the caller.
    }
  }

  const write = (entry: {
    level: LogLevel
    name: string
    message: string
    attributes?: Record<string, unknown>
    status?: LogRunStatus
    durationMs?: number
  }) => {
    const journal = currentJournal()
    if (!journal) {
      // `debug` is not something to suggest a journal for.
      if (!hintShown && entry.level !== "debug") {
        hintShown = true
        stdout(
          "info",
          'the event log is off. To see these events in Admin, add { resolve: "@gorgo/medusa-event-log", options: { providers: [...] } } to medusa-config.ts'
        )
      }
      return
    }
    try {
      journal.emit({
        name: entry.name,
        source,
        level: entry.level,
        message: entry.message,
        instanceId: options.instanceId ?? null,
        runId: state.run?.id ?? null,
        status: entry.status ?? null,
        durationMs: entry.durationMs ?? null,
        attributes: entry.attributes,
      })
    } catch {
      // `emit` swallows its own errors; this guards a broken registry.
    }
  }

  const make = (bound: Record<string, unknown> | undefined): EventLogger<C> => {
    const withBound = (attributes?: Record<string, unknown>) =>
      bound ? { ...bound, ...(attributes ?? {}) } : attributes

    const countProblem = (level: LogLevel) => {
      if (state.run && (level === "warn" || level === "error")) state.run.problems = (state.run.problems ?? 0) + 1
    }

    const leveled = (level: LogLevel) => (message: string, details?: EventLogDetails) => {
      stdout(level, message)
      countProblem(level)
      // Progress lines and workflow chatter are `info` without a name; on a big run there are
      // thousands, so they stay in stdout. Named events, `debug` and every problem go to the journal.
      if (level !== "info" || details?.event) {
        write({ level, name: details?.event ?? LOG_WRITTEN_EVENT, message, attributes: withBound(details?.attributes) })
      }
      return Promise.resolve()
    }

    const self: EventLogger<C> = {
      debug: leveled("debug"),
      info: leveled("info"),
      warn: leveled("warn"),
      error: leveled("error"),

      event(name, attributes, opts) {
        const level = opts?.level ?? "info"
        const message = opts?.message ?? name
        stdout(level, message)
        countProblem(level)
        write({ level, name, message, attributes: withBound(attributes as Record<string, unknown> | undefined) })
        return Promise.resolve()
      },

      startRun(name, attributes, opts) {
        state.run = { id: `run_${ulid()}`, name, startedAt: new Date(), problems: 0 }
        const message = opts?.message ?? `${name}.started`
        stdout("info", message)
        write({ level: "info", name: `${name}.started`, message, attributes: withBound(attributes) })
        return Promise.resolve(state.run)
      },

      finishRun(given, attributes, opts) {
        const run = state.run
        const name = run?.name ?? "run"
        const problems = run?.problems ?? 0
        const status: LogRunStatus = given ?? (problems > 0 ? "partial" : "succeeded")
        const level = FINISH_LEVEL[status] ?? "info"
        const message = opts?.message ?? `${name}.finished: ${status}`
        // A run kept between requests may come back from storage with its start as a string.
        const started = run ? new Date(run.startedAt).getTime() : NaN
        const durationMs = Number.isFinite(started) ? Date.now() - started : undefined
        stdout(level, message)
        write({
          level,
          name: `${name}.finished`,
          message,
          attributes: withBound(run ? { problems, ...(attributes ?? {}) } : attributes),
          status,
          durationMs,
        })
        state.run = null
        return Promise.resolve()
      },

      async group(name, fn, attributes) {
        await self.startRun(name, attributes)
        try {
          const result = await fn(self)
          await self.finishRun()
          return result
        } catch (error) {
          await self.finishRun("failed", { error: error instanceof Error ? error.message : String(error) })
          throw error
        }
      },

      stdout: {
        debug: (message) => stdout("debug", message),
        info: (message) => stdout("info", message),
        warn: (message) => stdout("warn", message),
        error: (message) => stdout("error", message),
      },

      with(attributes) {
        return make(withBound(attributes))
      },

      get currentRun() {
        return state.run
      },
    }
    return self
  }

  return make(undefined)
}
