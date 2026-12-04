import type { LogEvent, LogHistogramBucket, LogSchema, LogStorageCheckStep, LogStorageState } from "../../../event-log"
import type { AdminEventLogState } from "./entities"

export interface AdminLogListResponse {
  /** Newest first. Empty when `state` is not `ok`. */
  events: LogEvent[]
  /** Cursor of the next (older) page. */
  next: string | null
  limit: number
  /** How many events match the filters, over all pages; `null` when the storage cannot count. */
  count: number | null
  state: AdminEventLogState
  /** The storage that answered. */
  storage: string | null
}

export interface AdminLogResponse {
  event: LogEvent
}

export type AdminLogSchemaResponse = LogSchema

export interface AdminLogStoragesResponse {
  storages: LogStorageState[]
  /** Events written while no storage was configured, since the process started. */
  unstored: number
}

export interface AdminLogStorageTestResponse {
  ok: boolean
  detail: string | null
  event_id: string | null
  /** Reachable, written, found: what passed, what failed and what was not tried. */
  steps: LogStorageCheckStep[]
}

export interface AdminLogHistogramResponse {
  /** Every slice from `start` to `end`, oldest first, empty ones included. */
  buckets: LogHistogramBucket[]
  step_ms: number
  start: string
  end: string
  /** `ok` with `buckets`, or why there are none. A storage that cannot count by time says `unsupported`. */
  state: AdminEventLogState | "unsupported"
}
