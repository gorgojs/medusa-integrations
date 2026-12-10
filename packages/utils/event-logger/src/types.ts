import type { EventCatalog } from "./catalog"

/**
 * Levels a writer sends. The journal keeps `info` and above unless `medusa-config.ts` lowers its
 * `level` for a source; `debug` is for turning on while a problem is being found.
 */
export type LogLevel = "debug" | "info" | "warn" | "error"

/** Every level, from the least to the most severe. */
export const LOG_LEVELS: readonly LogLevel[] = ["debug", "info", "warn", "error"]

/** Outcome of a run, set on its `*.finished` event. */
export type LogRunStatus = "succeeded" | "failed" | "partial"

/** What a writer hands to the journal. Everything else (id, time, masking) the journal adds. */
export type LogEventInput = {
  /** `<area>.<action>` in the past tense, e.g. `exchange.catalog.imported`. */
  name: string
  /** Who wrote it, see `formatEventSource`. */
  source: string
  level?: LogLevel
  /** Full English text. Readers that know the catalog show a translation instead. */
  message?: string
  /** Defaults to now. */
  time?: Date | number
  instanceId?: string | null
  runId?: string | null
  status?: LogRunStatus | null
  durationMs?: number | null
  /** Counters, reasons, ids. Masked and size-limited by the journal before any storage sees them. */
  attributes?: Record<string, unknown>
}

/**
 * One language's texts: keys nested down to strings, the shape of Admin's i18n JSON. A catalog key
 * `onec.journal.events.imported.label` is the path `onec` → `journal` → `events` → `imported` →
 * `label`, and the string at its end is the text. A message may hold `{{attribute}}` placeholders.
 */
export type EventTranslationTree = { [key: string]: string | EventTranslationTree }

/**
 * Translations of a source's catalog: language code → that language's texts,
 * e.g. `{ en: { onec: { journal: { … } } }, ru: { … } }`. Usually the source's i18n JSON files,
 * imported as they are.
 */
export type EventTranslations = Record<string, EventTranslationTree>

/** The npm package a source ships in. */
export type EventPackage = { name: string; version: string }

/** What a source tells the journal about itself besides its catalog. */
export type EventSourceMeta = {
  /** The source's name in Admin, e.g. "Yandex Feed". Without it Admin shows the source itself. */
  label?: string
  /** Texts the catalog's `label`, `message` and `values` keys point at, for readers outside Admin. */
  translations?: EventTranslations
  package?: EventPackage
}

/**
 * What `@gorgo/medusa-event-log` puts in `globalThis[Symbol.for("gorgo.event-log")]` when it starts.
 * Writers find the journal through it without importing that package.
 */
export type GorgoEventLogRegistry = {
  version: 1
  /** Queues the event for every storage and returns its id. Never throws, never waits. */
  emit(event: LogEventInput): string | undefined
  /** Declares the catalog of a source, and its name, for Admin. */
  registerCatalog(source: string, catalog: EventCatalog, meta?: EventSourceMeta): void
}

export const GORGO_EVENT_LOG_REGISTRY = Symbol.for("gorgo.event-log")
