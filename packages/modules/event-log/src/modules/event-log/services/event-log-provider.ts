import type {
  EventLogSourceInfo,
  EventPackage,
  EventSourceMeta,
  EventTranslations,
  GorgoEventLogRegistry,
  LogCheckResult,
  LogNotice,
  LogCountQuery,
  LogEvent,
  LogEventInput,
  LogHistogramBucket,
  LogHistogramQuery,
  LogLevel,
  LogQuery,
  LogQueryResult,
  LogRecord,
  LogResource,
  LogStorageCheck,
  LogStorageCheckStep,
  LogStorageDescription,
  LogStorageState,
} from "../../../types"
import { takePendingEventSources } from "@gorgo/event-logger"
import { GORGO_EVENT_LOG_REGISTRY, LOG_LEVELS } from "../../../types"
import { sanitizeAttributes, truncateString } from "../../../lib/sanitize"
import { defineEvents, type EventCatalog } from "../../../lib/journal/event-catalog"
import { sourceHash } from "../../../lib/journal/source-hash"
import { ulid } from "../../../lib/ulid"
import { EventLogStorageUnavailable, type AbstractEventLogProvider } from "../utils/abstract-event-log-provider"
import { ProviderQueue, type QueueLogger, type QueueOptions } from "../utils/queue"
import type { EventLogLevelOptions, EventLogProviderRegistration } from "../types"

/** A registered storage with its provider instance. */
export type EventLogStorage = Pick<EventLogProviderRegistration, "id" | "identifier" | "isDefault"> & {
  provider: AbstractEventLogProvider
}

const RANK: Record<LogLevel, number> = Object.fromEntries(LOG_LEVELS.map((level, i) => [level, i])) as Record<LogLevel, number>

/**
 * Gets every event the moment it is written, already masked. `storageId` is set when the event went
 * to that storage only (the test event), not to all of them.
 */
export type EventLogListener = (record: LogRecord, storageId?: string) => void

/** Open Admin streams of one process. Past this, a new one is refused rather than slowing every write. */
export const MAX_LISTENERS = 100

/** Gets every source the journal learns: when it is new, and again whenever it changes. */
export type EventLogSourceListener = (info: EventLogSourceInfo) => void

export type EventLogSourceListenerOptions = {
  /**
   * Whether to get the sources read back from the database (`rememberStored`). The module, which
   * wrote them there, says `false`; a storage that sends them elsewhere wants them.
   */
  stored?: boolean
}

/** What one source told the journal, with the hash of its content. */
type KnownSource = {
  catalog: EventCatalog
  label?: string
  translations?: EventTranslations
  package?: EventPackage
  hash: string
  /** Read from the database and not registered by a writer of this process since. */
  stored: boolean
}

/** Printed once when something writes and no storage is configured. */
export const NOT_CONFIGURED_HINT = `[gorgo-event-log] The journal has no storage, events go to stdout only. Add one in medusa-config.ts:
  { resolve: "@gorgo/medusa-event-log", options: { providers: [{ resolve: "@gorgo/medusa-event-log/providers/event-log-local", id: "local" }] } }
See https://docs.gorgojs.com/medusa-modules/event-log`

/**
 * The storages of the process, one queue each, and the event catalogs. Like the provider service
 * of Medusa's analytics module, it stands between the module service and the providers: the module
 * service reads and writes through it, and it is what the process registry
 * (`globalThis[Symbol.for("gorgo.event-log")]`) points at, so a provider's container that cannot see the
 * module still reaches it.
 */
export default class EventLogProviderService implements GorgoEventLogRegistry {
  readonly version = 1 as const
  private readonly queues = new Map<string, ProviderQueue>()
  private readonly sources = new Map<string, KnownSource>()
  private readonly listeners = new Set<EventLogListener>()
  private readonly sourceListeners: { listener: EventLogSourceListener; stored: boolean }[] = []
  private hinted = false
  /** Events written while no storage was configured. */
  unstored = 0

  constructor(
    readonly storages: EventLogStorage[],
    private readonly logger?: QueueLogger & { info?: (message: string) => void },
    queueOptions: QueueOptions = {},
    private readonly levels: EventLogLevelOptions = {}
  ) {
    for (const storage of storages) {
      if (!storage.provider.enabled().ok) continue
      this.queues.set(
        storage.id,
        new ProviderQueue(storage.id, storage.provider, () => this.resource(), logger, queueOptions)
      )
    }
  }

  resource(): LogResource {
    return { "service.name": "medusa" }
  }

  /**
   * Whether the journal keeps an event of this level from this source: `level` of the module, or
   * the source's own in `levels`. `info` by default, so `debug` is dropped until someone turns it on.
   */
  keeps(source: string, level: LogLevel | undefined): boolean {
    const min = this.levels.levels?.[source] ?? this.levels.level ?? "info"
    return RANK[level && level in RANK ? level : "info"] >= RANK[min]
  }

  emit(input: LogEventInput): string | undefined {
    try {
      // Before anything else: dropped `debug` is the common case and must cost nothing.
      if (!this.keeps(input?.source, input?.level)) return undefined
      const record = this.toRecord(input)
      if (!record) return undefined
      if (!this.queues.size) {
        this.unstored += 1
        if (!this.hinted) {
          this.hinted = true
          this.logger?.info?.(NOT_CONFIGURED_HINT)
        }
        return record.id
      }
      for (const queue of this.queues.values()) queue.push(record)
      this.notify(record)
      return record.id
    } catch {
      return undefined
    }
  }

  /**
   * Hands every event written from now on to `listener`, before any storage has it: Admin shows new
   * events from here instead of waiting for a queue and a storage. Only this process's events.
   * Returns the unsubscribe function, or `undefined` when too many listen already.
   */
  subscribe(listener: EventLogListener): (() => void) | undefined {
    if (this.listeners.size >= MAX_LISTENERS) return undefined
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private notify(record: LogRecord, storageId?: string): void {
    for (const listener of this.listeners) {
      try {
        listener(record, storageId)
      } catch {
        // A listener that fails is its own problem: the write and the other listeners go on.
      }
    }
  }

  /** Masks, cuts and stamps an event. The rule is the same for every storage, so it is applied here. */
  toRecord(input: LogEventInput): LogRecord | undefined {
    if (!input?.name || !input.source) return undefined
    const level = input.level && input.level in RANK ? input.level : "info"
    const time = input.time instanceof Date ? input.time.getTime() : typeof input.time === "number" ? input.time : Date.now()
    return {
      id: ulid(time),
      time,
      level,
      name: input.name,
      message: truncateString(input.message || input.name),
      source: input.source,
      instanceId: input.instanceId ?? null,
      runId: input.runId ?? null,
      status: input.status ?? null,
      durationMs: typeof input.durationMs === "number" && Number.isFinite(input.durationMs) ? Math.round(input.durationMs) : null,
      attributes: sanitizeAttributes(input.attributes ?? {}),
    }
  }

  registerCatalog(source: string, catalog: EventCatalog, meta?: EventSourceMeta): void {
    const known = this.sources.get(source)
    // Writers are made per request and register each time with the same objects; that costs a
    // few comparisons and nothing else.
    if (
      known &&
      !known.stored &&
      (known.catalog === catalog || !Object.keys(catalog ?? {}).length) &&
      (!meta?.translations || known.translations === meta.translations) &&
      (!meta?.label || known.label === meta.label) &&
      (!meta?.package || samePackage(known.package, meta.package))
    ) {
      return
    }
    try {
      if (known?.catalog !== catalog) defineEvents(catalog)
    } catch (error) {
      this.logger?.warn(`[gorgo-event-log] catalog of ${source} is invalid and ignored: ${(error as Error).message}`)
      return
    }
    // A writer that gives only a name, or no translations, keeps what another writer of the source gave.
    const next = {
      catalog: Object.keys(catalog ?? {}).length ? catalog : (known?.catalog ?? {}),
      label: meta?.label ?? known?.label,
      translations: meta?.translations ?? known?.translations,
      package: meta?.package ?? known?.package,
    }
    const hash =
      known && next.catalog === known.catalog && next.translations === known.translations ? known.hash : sourceHash(next)
    this.sources.set(source, { ...next, hash, stored: false })
    const changed =
      !known || known.hash !== hash || known.label !== next.label || !samePackage(known.package, next.package)
    // A source read from the database and registered again with the same content is news to no one.
    if (changed) this.announce(source)
  }

  /**
   * Sources the module read back from the database. A source a writer of this process registered
   * wins; the others are known from now on and handed to every listener that wants stored ones, so
   * a storage hears of a provider that has not written since the restart.
   */
  rememberStored(infos: EventLogSourceInfo[]): void {
    for (const info of infos) {
      if (!info?.source || this.sources.has(info.source)) continue
      const known: KnownSource = {
        catalog: info.catalog ?? {},
        label: info.label,
        translations: info.translations,
        package: info.package,
        hash: info.hash || sourceHash({ catalog: info.catalog ?? {}, translations: info.translations }),
        stored: true,
      }
      this.sources.set(info.source, known)
      this.announce(info.source)
    }
  }

  /**
   * Adds a listener for every source the journal learns or sees changed. It gets the sources known
   * already at once, so it may subscribe late.
   */
  onSource(listener: EventLogSourceListener, options: EventLogSourceListenerOptions = {}): void {
    const entry = { listener, stored: options.stored ?? true }
    this.sourceListeners.push(entry)
    for (const source of this.sources.keys()) this.announce(source, entry)
  }

  private announce(source: string, only?: { listener: EventLogSourceListener; stored: boolean }): void {
    const known = this.sources.get(source)
    if (!known) return
    const info: EventLogSourceInfo = { source, catalog: known.catalog, hash: known.hash }
    if (known.label) info.label = known.label
    if (known.translations) info.translations = known.translations
    if (known.package) info.package = known.package
    for (const entry of only ? [only] : this.sourceListeners) {
      if (known.stored && !entry.stored) continue
      try {
        entry.listener(info)
      } catch {
        // Keeping or sending a catalog is never a reason to fail a writer or the other listeners.
      }
    }
  }

  /**
   * Catalogs the writers of this process registered. The ones read back from the database are left
   * out: the module reads the table itself, and its copy is newer than what was there at start.
   */
  listCatalogs(): Record<string, EventCatalog> {
    const catalogs: Record<string, EventCatalog> = {}
    for (const [source, known] of this.sources) {
      if (!known.stored && Object.keys(known.catalog).length) catalogs[source] = known.catalog
    }
    return catalogs
  }

  /** Names of sources the writers of this process gave, `source → label`. */
  listLabels(): Record<string, string> {
    const labels: Record<string, string> = {}
    for (const [source, known] of this.sources) if (!known.stored && known.label) labels[source] = known.label
    return labels
  }

  /** The storage Admin reads from: the given one, or the default. */
  readable(storageId?: string): EventLogStorage | undefined {
    const readable = this.storages.filter((s) => typeof s.provider.query === "function")
    if (storageId) return readable.find((s) => s.id === storageId)
    return readable.find((s) => s.isDefault) ?? (readable.length === 1 ? readable[0] : undefined)
  }

  async query(query: LogQuery, storageId?: string): Promise<LogQueryResult> {
    const storage = this.readable(storageId)
    if (!storage) throw new EventLogStorageUnavailable("No readable storage is configured", "rejected")
    return storage.provider.query!(query)
  }

  /** How many events match, or `null` when the storage cannot count. */
  async count(query: LogCountQuery, storageId?: string): Promise<number | null> {
    const storage = this.readable(storageId)
    if (!storage?.provider.count) return null
    return storage.provider.count(query)
  }

  /** Events per level and time slice, or `null` when the storage cannot tell. */
  async histogram(query: LogHistogramQuery, storageId?: string): Promise<LogHistogramBucket[] | null> {
    const storage = this.readable(storageId)
    if (!storage?.provider.histogram) return null
    return storage.provider.histogram(query)
  }

  async get(id: string, storageId?: string): Promise<LogEvent | null> {
    const storage = this.readable(storageId)
    if (!storage) throw new EventLogStorageUnavailable("No readable storage is configured", "rejected")
    if (storage.provider.get) return storage.provider.get(id)
    return null
  }

  listStorages(): LogStorageState[] {
    const fallbackDefault = this.readable()?.id
    return this.storages.map((storage) => {
      const enabled = storage.provider.enabled()
      const state = this.queues.get(storage.id)?.state
      const described = describe(storage.provider)
      return {
        id: storage.id,
        provider: storage.identifier,
        readable: typeof storage.provider.query === "function",
        is_default: storage.id === fallbackDefault,
        enabled: enabled.ok,
        detail: enabled.detail ?? null,
        address: described.address ?? null,
        kept: described.kept ?? null,
        capacity: described.capacity ?? null,
        level: this.levels.level ?? "info",
        queued: state?.queued ?? 0,
        sent: state?.sent ?? 0,
        dropped: state?.dropped ?? 0,
        last_success_at: state?.lastSuccessAt?.toISOString() ?? null,
        last_error: state?.lastError ? { at: state.lastError.at.toISOString(), message: state.lastError.message } : null,
        notices: noticesOf(storage.provider),
      }
    })
  }

  /**
   * "Check storage" in Admin, in three steps: the storage answers (`check`), a test event
   * `event_log.test_sent` is written straight to it, bypassing the queue, and the event is found by
   * id, which proves Admin will see what is written. A step after a failed one is skipped. A storage
   * Admin cannot read stops after the write.
   */
  async testStorage(storageId: string, options: { findTimeoutMs?: number; pollMs?: number } = {}): Promise<LogStorageCheck> {
    const storage = this.storages.find((s) => s.id === storageId)
    if (!storage) return { ok: false, detail: `No storage "${storageId}"`, steps: [] }
    const enabled = storage.provider.enabled()
    if (!enabled.ok) return { ...enabled, steps: [] }
    const steps: LogStorageCheckStep[] = []
    const fail = (step: LogStorageCheckStep): LogStorageCheck => {
      steps.push(step)
      for (const next of ["reachable", "written", "found"] as const) {
        if (!steps.some((s) => s.step === next)) steps.push({ step: next, state: "skipped" })
      }
      return { ok: false, detail: step.detail, steps }
    }

    let started = Date.now()
    if (storage.provider.check) {
      try {
        const check = await storage.provider.check()
        if (!check.ok) return fail({ step: "reachable", state: "failed", ms: Date.now() - started, detail: check.detail })
      } catch (error) {
        return fail({ step: "reachable", state: "failed", ms: Date.now() - started, detail: (error as Error).message })
      }
    }
    steps.push({ step: "reachable", state: "ok", ms: Date.now() - started })

    const record = this.toRecord({
      name: "event_log.test_sent",
      source: "app",
      message: "Test event sent from Medusa Admin",
    })!
    started = Date.now()
    try {
      await storage.provider.export([record], this.resource())
    } catch (error) {
      return fail({ step: "written", state: "failed", ms: Date.now() - started, detail: (error as Error).message })
    }
    steps.push({ step: "written", state: "ok", ms: Date.now() - started })
    // Admin shows it from the stream right away, before the storage makes it searchable.
    this.notify(record, storage.id)

    if (!storage.provider.get) {
      steps.push({ step: "found", state: "skipped" })
      return { ok: true, event_id: record.id, steps }
    }
    const timeout = options.findTimeoutMs ?? 10_000
    const poll = options.pollMs ?? 250
    started = Date.now()
    let lastError: string | undefined
    for (;;) {
      try {
        if (await storage.provider.get(record.id)) {
          steps.push({ step: "found", state: "ok", ms: Date.now() - started })
          return { ok: true, event_id: record.id, steps }
        }
      } catch (error) {
        lastError = (error as Error).message
      }
      if (Date.now() - started >= timeout) break
      await new Promise((resolve) => setTimeout(resolve, poll))
    }
    const result = fail({
      step: "found",
      state: "failed",
      ms: Date.now() - started,
      detail: lastError ?? `Not found by id after ${Math.round(timeout / 1000)} s`,
    })
    return { ...result, event_id: record.id }
  }

  async flush(): Promise<void> {
    await Promise.all([...this.queues.values()].map((q) => q.flush()))
  }

  async shutdown(): Promise<void> {
    await Promise.all([...this.queues.values()].map((q) => q.shutdown()))
  }

  /**
   * Makes this service the one other packages find. The latest started one wins. Sources that
   * packages registered while loading, before the journal existed, are taken over first.
   */
  publish(): void {
    for (const pending of takePendingEventSources()) {
      try {
        this.registerCatalog(pending.source, pending.catalog, pending.meta)
      } catch {
        // One broken catalog does not keep the others out.
      }
    }
    ;(globalThis as Record<symbol, unknown>)[GORGO_EVENT_LOG_REGISTRY] = this
  }
}


function describe(provider: { describe?(): LogStorageDescription }): LogStorageDescription {
  try {
    return provider.describe?.() ?? {}
  } catch {
    return {}
  }
}

function noticesOf(provider: { notices?(): LogNotice[] }): LogNotice[] {
  try {
    return provider.notices?.() ?? []
  } catch {
    return []
  }
}

function samePackage(a: EventPackage | undefined, b: EventPackage | undefined): boolean {
  return a?.name === b?.name && a?.version === b?.version
}
