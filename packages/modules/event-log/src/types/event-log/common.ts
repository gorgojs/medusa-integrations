import type { EventAttributeType, EventCatalog } from "../../lib/journal/event-catalog"
import type { EventPackage, EventTranslations, LogLevel, LogRunStatus } from "@gorgo/event-logger"

// The writer's side of the contract lives in `@gorgo/event-logger`.
export type {
  EventPackage,
  EventSourceMeta,
  EventTranslations,
  GorgoEventLogRegistry,
  LogEventInput,
  LogLevel,
  LogRunStatus,
} from "@gorgo/event-logger"
export { GORGO_EVENT_LOG_REGISTRY, LOG_LEVELS } from "@gorgo/event-logger"

/**
 * What the journal knows about one source, handed to the module and to every storage with
 * `onSource` when the source is new or has changed.
 */
export type EventLogSourceInfo = {
  /** `integration:1c`, `plugin:<package>`, `app` or `app:<name>`. */
  source: string
  catalog: EventCatalog
  label?: string
  translations?: EventTranslations
  package?: EventPackage
  /** sha256 of the catalog and the translations, see `sourceHash`. Equal content, equal hash, in any process. */
  hash: string
}

/** One event as the module hands it to providers: masked, with its id and time fixed. */
export type LogRecord = {
  /** ULID: sortable, and its first 48 bits are `time`. */
  id: string
  /** Milliseconds since the epoch. */
  time: number
  level: LogLevel
  name: string
  message: string
  source: string
  instanceId: string | null
  runId: string | null
  status: LogRunStatus | null
  durationMs: number | null
  attributes: Record<string, unknown>
}

/** Resource attributes of the process that writes, sent once per batch. */
export type LogResource = Record<string, string | number | boolean>

/** `has`: a `list` attribute holds the value, e.g. `order_ids` of a 1C export holds one order. */
export type LogFacetOp = "=" | ">" | ">=" | "<" | "<=" | "in" | "has"

export type LogFacetFilter = {
  /** The attribute key, without the `attr.` prefix. */
  key: string
  op: LogFacetOp
  /** A number for comparisons, a string for `=` and `has`, a list of strings for `in`. */
  value: string | number | string[]
}

/** A read request as a tree; each provider translates it to its own query language. */
export type LogQuery = {
  from?: Date
  to?: Date
  level?: LogLevel[]
  source?: string[]
  event?: string[]
  runId?: string
  /** One instance of a source with several, e.g. `eu` of `int_apiship_eu`. `""` is the events written without one. */
  instance?: string
  /** Only the events that close a run, the ones with a status. */
  finished?: boolean
  /**
   * What the merchant typed in the search: words of the message or part of the event name,
   * case-insensitive, or the exact id of an event or a run.
   */
  text?: string
  facets?: LogFacetFilter[]
  /**
   * At least one of these matches: the events of an order and of everything tied to it (its cart,
   * payment sessions, payments), each under its own key. Built by the backend, never by the browser.
   */
  anyFacets?: LogFacetFilter[]
  /** 1–100. */
  limit: number
  /** `next` of the previous page. Only with the default order and no `offset`. */
  cursor?: string
  /** Newest first when absent. */
  order?: LogOrder
  /** Events to skip, for a page other than the first in a sorted list. */
  offset?: number
}

/** Columns a page can be sorted by. */
export const LOG_ORDER_FIELDS = ["time", "source", "level", "event"] as const
export type LogOrderField = (typeof LOG_ORDER_FIELDS)[number]
/** One column and its direction; ties go newest first. A level sorts by severity, not by name. */
export type LogOrder = { field: LogOrderField; desc: boolean }

/** A count request: the filters of a read, without its page. */
export type LogCountQuery = Omit<LogQuery, "limit" | "cursor" | "order" | "offset">

/** Events per level in slices of `stepMs`, for the volume chart above the table. */
export type LogHistogramQuery = Omit<LogCountQuery, "from" | "to"> & { from: Date; to: Date; stepMs: number }

/** One slice of the chart: its start, aligned to a multiple of the step since the epoch, and the events in it by level. */
export type LogHistogramBucket = { time: string; counts: Partial<Record<LogLevel, number>> }

/** One event as readers see it. Snake case: it goes over HTTP as is. */
export type LogEvent = {
  id: string
  /** ISO time. */
  time: string
  level: LogLevel | string
  event: string
  message: string
  source: string | null
  instance_id: string | null
  run_id: string | null
  status: LogRunStatus | string | null
  duration_ms: number | null
  attributes: Record<string, unknown>
}

export type LogQueryResult = {
  /** In the requested order, newest first by default. */
  events: LogEvent[]
  /** Cursor of the next (older) page; absent on the last one. */
  next?: string
}

export type LogCheckResult = { ok: boolean; detail?: string }

/**
 * What a provider can say about its storage without going to the network, for its card in Admin:
 * where it writes and, for one in memory, how full it is.
 */
export type LogStorageDescription = {
  /** Where the storage is, without credentials, e.g. `http://victorialogs:9428`. */
  address?: string
  /** Events kept now, for a storage with a fixed capacity. */
  kept?: number
  capacity?: number
}

/**
 * One step of a storage check: the storage answers, a test event is written to it, the event is
 * found by a search. A step after a failed one is `skipped`.
 */
export type LogStorageCheckStep = {
  step: "reachable" | "written" | "found"
  state: "ok" | "failed" | "skipped"
  /** How long the step took: the answer, the write, or the time until the event was searchable. */
  ms?: number
  detail?: string
}

/** The result of "Check storage": `ok` when every step passed. */
export type LogStorageCheck = LogCheckResult & { event_id?: string; steps: LogStorageCheckStep[] }

/**
 * Something the merchant should know about a storage, shown as a banner in Admin. `code` picks the
 * translated title and description; `message` is the English fallback. `sources` lists the journal sources it is
 * about, e.g. those the storage no longer keeps.
 */
export type LogNotice = {
  level: "error" | "warning" | "info"
  code: string
  message: string
  sources?: string[]
  /** Values for the translated text, e.g. `{ date: "2027-01-01" }`. */
  values?: Record<string, string>
  /**
   * The one link that fixes it, e.g. the checkout of a subscription. `code` picks the button's
   * translated label.
   */
  action?: LogNoticeAction
}

export type LogNoticeAction = { code: string; href: string }

/** What a storage looks like from Admin. */
export type LogStorageState = {
  id: string
  /** The provider's identifier, e.g. `event-log-victorialogs`. */
  provider: string
  readable: boolean
  is_default: boolean
  /** `false` when the provider decided at start it cannot write, e.g. without its credentials. */
  enabled: boolean
  /** Why it is disabled, or a warning such as "in memory in production". */
  detail: string | null
  /** From the provider's `describe()`. */
  address: string | null
  kept: number | null
  capacity: number | null
  /** The lowest level the journal keeps. Set for the whole module, so the same for every storage. */
  level: LogLevel
  queued: number
  sent: number
  dropped: number
  last_success_at: string | null
  last_error: { at: string; message: string } | null
  /** From the provider's `notices()`; empty when it has none. */
  notices: LogNotice[]
}

/** Catalogs by source, the facets merged over all of them, and the names writers gave their sources. */
export type LogSchema = {
  catalogs: Record<string, EventCatalog>
  facets: Record<string, EventAttributeType>
  /** `source → label`, e.g. `{ "plugin:@gorgo/medusa-feed-yandex": "Yandex Feed" }`. */
  labels: Record<string, string>
}
