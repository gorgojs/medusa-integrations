import { SEVERITY_NUMBER } from "./otlp"
import type { LogOrder, LogQuery, LogRecord } from "../types"

/** Newest first: the order of a page that asks for none. */
export const DEFAULT_LOG_ORDER: LogOrder = { field: "time", desc: true }

export function isDefaultOrder(order: LogOrder | undefined): boolean {
  return !order || (order.field === DEFAULT_LOG_ORDER.field && order.desc === DEFAULT_LOG_ORDER.desc)
}

/**
 * Whether a page continues from `cursor`, the id of the last event before it. Only a newest-first
 * page without an offset does: ids are ULIDs, so "older than the cursor" is a filter. A page sorted
 * by another column, or opened at an offset, skips by count instead.
 */
export function pagesByCursor(query: Pick<LogQuery, "order" | "offset">): boolean {
  return isDefaultOrder(query.order) && !query.offset
}

const severity = (level: string) => SEVERITY_NUMBER[level as keyof typeof SEVERITY_NUMBER] ?? 0

const KEY: Record<LogOrder["field"], (r: LogRecord) => string | number> = {
  time: (r) => r.time,
  source: (r) => r.source,
  level: (r) => severity(r.level),
  event: (r) => r.name,
}

/** Records in `order`, ties newest first, as VictoriaLogs sorts them. */
export function compareRecords(order: LogOrder = DEFAULT_LOG_ORDER): (a: LogRecord, b: LogRecord) => number {
  const key = KEY[order.field]
  const sign = order.desc ? -1 : 1
  const newestFirst = (a: LogRecord, b: LogRecord) => b.time - a.time || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
  return (a, b) => {
    const x = key(a)
    const y = key(b)
    if (x !== y) return (x < y ? -1 : 1) * sign
    // Within one time the id breaks the tie, in the same direction as the time.
    if (order.field === "time") return (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) * sign
    return newestFirst(a, b)
  }
}
