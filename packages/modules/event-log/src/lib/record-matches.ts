import { pagesByCursor } from "./log-order"
import { isUlid } from "./ulid"
import type { LogFacetFilter, LogQuery, LogRecord } from "../types"

function facetMatches(value: unknown, facet: LogFacetFilter): boolean {
  if (value === undefined || value === null) return false
  switch (facet.op) {
    case ">":
    case ">=":
    case "<":
    case "<=": {
      const n = typeof value === "number" ? value : Number(value)
      if (!Number.isFinite(n) || typeof facet.value !== "number") return false
      if (facet.op === ">") return n > facet.value
      if (facet.op === ">=") return n >= facet.value
      if (facet.op === "<") return n < facet.value
      return n <= facet.value
    }
    case "has": {
      const wanted = String(facet.value)
      if (Array.isArray(value)) return value.map(String).includes(wanted)
      if (typeof value !== "string") return false
      try {
        const list = JSON.parse(value)
        return Array.isArray(list) && list.map(String).includes(wanted)
      } catch {
        return false
      }
    }
    default: {
      const wanted = (Array.isArray(facet.value) ? facet.value : [facet.value]).map(String)
      return wanted.includes(String(value))
    }
  }
}

/** The search box: the message or the event name contains it, or it is the event's or the run's id. */
function textMatches(record: LogRecord, text: string): boolean {
  if (record.id === text || record.runId === text) return true
  const lower = text.toLowerCase()
  return record.message.toLowerCase().includes(lower) || record.name.toLowerCase().includes(lower)
}

/**
 * The same filters VictoriaLogs applies, in memory: for `event-log-local`, for the live stream Admin
 * listens to, and for the conformance suite's own checks.
 */
export function recordMatches(record: LogRecord, query: Omit<LogQuery, "limit">): boolean {
  if (query.from && record.time < query.from.getTime()) return false
  if (query.to && record.time > query.to.getTime()) return false
  if (query.level?.length && !query.level.includes(record.level)) return false
  if (query.source?.length && !query.source.includes(record.source)) return false
  if (query.event?.length && !query.event.includes(record.name)) return false
  if (query.runId && record.runId !== query.runId) return false
  if (query.instance !== undefined && (record.instanceId ?? "") !== query.instance) return false
  if (query.finished && !record.status) return false
  if (query.text?.trim() && !textMatches(record, query.text.trim())) return false
  for (const facet of query.facets ?? []) {
    if (!facetMatches(record.attributes[facet.key], facet)) return false
  }
  if (query.anyFacets?.length && !query.anyFacets.some((facet) => facetMatches(record.attributes[facet.key], facet))) {
    return false
  }
  if (query.cursor && isUlid(query.cursor) && pagesByCursor(query) && record.id >= query.cursor) return false
  return true
}
