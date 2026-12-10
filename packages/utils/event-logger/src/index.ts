// ── Writing ──────────────────────────────────────────────────────────────────
// How a plugin, an integration or the store's code writes the Gorgo Event Log. Has no dependencies
// and works without `@gorgo/medusa-event-log` configured: then it writes to the Medusa logger only.
export { findJournal, getEventLogger, LOG_WRITTEN_EVENT } from "./event-logger"
export type { ContainerLike, EventLogDetails, EventLogger, EventLoggerOptions, EventRun } from "./event-logger"
export { packageInfo } from "./package-info"
export { registerEventSource, takePendingEventSources } from "./register-source"
export type { EventSourceRegistration, PendingEventSource } from "./register-source"
export { formatEventSource, isEventSource } from "./source"
export type { EventSource } from "./source"

// ── Event catalog ────────────────────────────────────────────────────────────
export {
  catalogFacets,
  defineEvents,
  FACET_ATTRIBUTE_TYPES,
  mergeFacets,
  NUMERIC_ATTRIBUTE_TYPES,
} from "./catalog"
export type {
  EventAttributeDef,
  EventAttributes,
  EventAttributeType,
  EventCatalog,
  EventDef,
  EventEntityKind,
} from "./catalog"

// ── The contract with the journal ────────────────────────────────────────────
export { GORGO_EVENT_LOG_REGISTRY, LOG_LEVELS } from "./types"
export type {
  EventPackage,
  EventSourceMeta,
  EventTranslations,
  EventTranslationTree,
  GorgoEventLogRegistry,
  LogEventInput,
  LogLevel,
  LogRunStatus,
} from "./types"
export { isUlid, ulid, ulidTime } from "./ulid"
