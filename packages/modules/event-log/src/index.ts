// ── Writing ──────────────────────────────────────────────────────────────────
// The writer lives in `@gorgo/event-logger`, which has no dependencies, so plugins and store code
// write the journal without depending on this plugin. Re-exported here for code that has it anyway.
export {
  catalogFacets,
  defineEvents,
  FACET_ATTRIBUTE_TYPES,
  findJournal,
  formatEventSource,
  getEventLogger,
  isEventSource,
  mergeFacets,
  NUMERIC_ATTRIBUTE_TYPES,
  packageInfo,
  registerEventSource,
} from "@gorgo/event-logger"
export type {
  ContainerLike,
  EventAttributeDef,
  EventAttributes,
  EventAttributeType,
  EventCatalog,
  EventDef,
  EventEntityKind,
  EventLogDetails,
  EventLogger,
  EventLoggerOptions,
  EventRun,
  EventPackage,
  EventSource,
  EventSourceMeta,
  EventTranslations,
  EventTranslationTree,
} from "@gorgo/event-logger"

// ── Storages ─────────────────────────────────────────────────────────────────
// The contract a storage implements, for a provider of your own.
export {
  AbstractEventLogProvider,
  EventLogExportRejected,
  EventLogStorageUnavailable,
  recordToEvent,
} from "./modules/event-log/utils"
export { EVENT_LOG_MODULE } from "./modules/event-log"
export type { EventLogModuleOptions, EventLogProviderEntry } from "./modules/event-log/types"
export type { EventLogModuleService } from "./modules/event-log/services"

// ── Types ────────────────────────────────────────────────────────────────────
export { GORGO_EVENT_LOG_REGISTRY, LOG_LEVELS, LOG_ORDER_FIELDS } from "./types"
export { canonicalJson, sourceHash } from "./lib/journal/source-hash"
export type {
  EventLogSourceInfo,
  GorgoEventLogRegistry,
  LogCheckResult,
  LogNotice,
  LogNoticeAction,
  LogEvent,
  LogEventInput,
  LogFacetFilter,
  LogFacetOp,
  LogLevel,
  LogCountQuery,
  LogHistogramBucket,
  LogHistogramQuery,
  LogOrder,
  LogOrderField,
  LogQuery,
  LogQueryResult,
  LogRecord,
  LogResource,
  LogRunStatus,
  LogSchema,
  LogStorageCheck,
  LogStorageCheckStep,
  LogStorageDescription,
  LogStorageState,
} from "./types"
export type * from "./types/http"
