import type {
  EventLogSourceInfo,
  LogCheckResult,
  LogCountQuery,
  LogHistogramBucket,
  LogHistogramQuery,
  LogNotice,
  LogEvent,
  LogQuery,
  LogQueryResult,
  LogRecord,
  LogResource,
  LogStorageDescription,
} from "../../../types"

/**
 * A storage of the journal. The module buffers, batches, retries and masks; a provider only moves a
 * batch to its storage and, if Admin can read from it, answers queries.
 *
 * Register one with `ModuleProvider(EVENT_LOG_MODULE, { services: [MyProvider] })` and list it in
 * the `providers` of `@gorgo/medusa-event-log`. Options come in snake case, as for Medusa providers.
 */
export abstract class AbstractEventLogProvider<TOptions = Record<string, unknown>> {
  /** `event-log-<name>`, such as `event-log-victorialogs`. */
  static identifier: string

  protected readonly options_: TOptions

  constructor(_cradle: Record<string, unknown>, options?: TOptions) {
    this.options_ = (options ?? {}) as TOptions
  }

  /** Called by Medusa before the provider is registered; throw to refuse the options. */
  static validateOptions?(options: Record<string, unknown> | undefined): void

  /**
   * Writes one batch. Throw to have the module retry it; throw a `EventLogExportRejected` to drop it
   * (the storage will refuse it again).
   */
  abstract export(records: LogRecord[], resource: LogResource): Promise<void>

  /** Whether this provider can write at all, decided once at start. A disabled one gets no batches. */
  enabled(): LogCheckResult {
    return { ok: true }
  }

  /** Readable storages implement these; Admin reads from the default one. */
  query?(query: LogQuery): Promise<LogQueryResult>
  get?(id: string): Promise<LogEvent | null>
  /** How many events match, for "1 — 20 of 45" under the table. Optional: without it Admin shows no total. */
  count?(query: LogCountQuery): Promise<number>
  /**
   * Events per level in slices of `query.stepMs`, for the volume chart in Admin. A slice starts at a
   * multiple of the step since the epoch; empty slices may be left out. Optional: without it Admin
   * shows no chart.
   */
  histogram?(query: LogHistogramQuery): Promise<LogHistogramBucket[]>

  /**
   * Where the storage is and how full, for its card in Admin. Called on every look at the storages,
   * so it must not go to the network. Never return credentials.
   */
  describe?(): LogStorageDescription

  /**
   * What Admin should say about this storage right now, from what the provider already knows. Called
   * on every look at the storages, so it must not go to the network.
   */
  notices?(): LogNotice[]

  /** A round trip to the storage, for the status block in Admin. */
  check?(): Promise<LogCheckResult>

  /**
   * Called with every source the journal knows when the provider starts, then with each new or
   * changed one: its catalog, translations, label, package and hash. For a storage whose readers are
   * not Admin and need the catalogs too. Not awaited; what it throws is ignored. Only enabled
   * providers get it.
   */
  onSource?(info: EventLogSourceInfo): void

  shutdown?(): Promise<void>
}

/** Thrown from `export` when retrying is pointless: a 400 or 401 will fail the same way again. */
export class EventLogExportRejected extends Error {
  constructor(message: string) {
    super(message)
    this.name = "EventLogExportRejected"
  }
}

/** Thrown from `query` and `get` when the storage cannot answer; Admin says "storage unavailable". */
export class EventLogStorageUnavailable extends Error {
  constructor(
    message: string,
    readonly reason: "rejected" | "unreachable" = "unreachable"
  ) {
    super(message)
    this.name = "EventLogStorageUnavailable"
  }
}

/** A record as readers see it. */
export function recordToEvent(record: LogRecord): LogEvent {
  return {
    id: record.id,
    time: new Date(record.time).toISOString(),
    level: record.level,
    event: record.name,
    message: record.message,
    source: record.source,
    instance_id: record.instanceId,
    run_id: record.runId,
    status: record.status,
    duration_ms: record.durationMs,
    attributes: record.attributes,
  }
}
