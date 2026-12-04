import type { LogEvent, LogFacetFilter, LogHistogramQuery, LogQuery } from "../types"
import { isDefaultOrder, pagesByCursor } from "./log-order"
import { isUlid } from "./ulid"

/**
 * `LogQuery` as LogsQL, and VictoriaLogs rows back as `LogEvent`. Filters come from the merchant's
 * Admin, so every value is quoted here and every number is written from an already parsed number;
 * raw LogsQL from outside is never accepted.
 */

/** Stored field names. The journal's own dimensions live under `gorgo.*`, attributes under `attr.*`. */
export const FIELD = {
  id: "gorgo.event_id",
  name: "event.name",
  level: "severity_text",
  source: "gorgo.source",
  instance: "gorgo.instance_id",
  run: "gorgo.run_id",
  status: "gorgo.status",
  duration: "gorgo.duration_ms",
  attr: "attr.",
} as const

/** A LogsQL quoted string. Control characters are dropped: they never belong in a filter value. */
export function quoteLogsQL(value: string): string {
  return JSON.stringify(value.replace(/[\u0000-\u001f\u007f]/g, ""))
}

function anyOf(field: string, values: string[]): string {
  const name = quoteLogsQL(field)
  return values.length === 1 ? `${name}:=${quoteLogsQL(values[0])}` : `${name}:in(${values.map(quoteLogsQL).join(", ")})`
}

const COMPARE: Record<string, string> = { ">": ">", ">=": ">=", "<": "<", "<=": "<=" }

function facetFilter(facet: LogFacetFilter): string | undefined {
  const field = FIELD.attr + facet.key
  if (facet.op in COMPARE) {
    // Only a finite number reaches the query, written by us rather than copied from the input.
    if (typeof facet.value !== "number" || !Number.isFinite(facet.value)) return undefined
    return `${quoteLogsQL(field)}:${COMPARE[facet.op]}${facet.value}`
  }
  if (facet.op === "has") {
    // A list is stored as its JSON, `["order_1","order_2"]`; an id is a whole word of it.
    if (typeof facet.value !== "string" || facet.value === "") return undefined
    return `${quoteLogsQL(field)}:${quoteLogsQL(facet.value)}`
  }
  const values = (Array.isArray(facet.value) ? facet.value : [facet.value])
    .map((v) => (typeof v === "number" && Number.isFinite(v) ? String(v) : v))
    .filter((v): v is string => typeof v === "string" && v !== "")
  return values.length ? anyOf(field, values) : undefined
}

const LOWEST_ULID = "00000000000000000000000000"

/** A regular expression that matches `text` literally. */
function literalRegexp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * The search box: words of the message, part of the event name (`cancel` finds
 * `payment.cancel_failed`), or the exact id of an event or a run, all case-insensitive except the ids.
 */
function textFilter(text: string): string {
  const value = quoteLogsQL(text)
  const any = [
    `_msg:i(${value})`,
    `${quoteLogsQL(FIELD.name)}:~${quoteLogsQL(`(?i)${literalRegexp(text)}`)}`,
    `${quoteLogsQL(FIELD.id)}:=${value}`,
    `${quoteLogsQL(FIELD.run)}:=${value}`,
  ]
  return `(${any.join(" or ")})`
}

/** The filter part of a query: everything before the first pipe. */
export function buildFilter(query: Omit<LogQuery, "limit">): string {
  const parts: string[] = []
  const list = (field: string, values: string[] | undefined) => {
    const clean = (values ?? []).filter((v) => typeof v === "string" && v !== "")
    if (clean.length) parts.push(anyOf(field, clean))
  }
  list(FIELD.source, query.source)
  list(FIELD.name, query.event)
  list(FIELD.level, query.level)
  if (query.runId) parts.push(anyOf(FIELD.run, [query.runId]))
  // `field:""` is LogsQL for a field that is empty or missing: the events written without an instance.
  if (query.instance !== undefined) {
    parts.push(query.instance ? anyOf(FIELD.instance, [query.instance]) : `${quoteLogsQL(FIELD.instance)}:""`)
  }
  if (query.finished) parts.push(`${quoteLogsQL(FIELD.status)}:*`)
  for (const facet of query.facets ?? []) {
    const filter = facetFilter(facet)
    if (filter) parts.push(filter)
  }
  const any = (query.anyFacets ?? []).map(facetFilter).filter((f): f is string => !!f)
  if (any.length) parts.push(any.length === 1 ? any[0] : `(${any.join(" or ")})`)
  // Asked for, but nothing usable: no event matches, rather than every event.
  else if (query.anyFacets?.length) parts.push(`${quoteLogsQL(FIELD.id)}:=""`)
  const text = query.text?.trim()
  if (text) parts.push(textFilter(text))
  // Older than the last event of the previous page. Ids are ULIDs, so this is "earlier".
  if (query.cursor && isUlid(query.cursor) && pagesByCursor(query)) {
    parts.push(`${quoteLogsQL(FIELD.id)}:string_range(${quoteLogsQL(LOWEST_ULID)}, ${quoteLogsQL(query.cursor)})`)
  }
  // Every event the journal writes carries `gorgo.event_id`; this also keeps out foreign log lines.
  parts.push(`${quoteLogsQL(FIELD.id)}:*`)
  return parts.join(" ")
}

/** Stored fields the columns sort by. A level sorts by its severity number, so errors are highest. */
const SORT_FIELD = { time: "_time", source: FIELD.source, level: "severity_number", event: FIELD.name } as const

/**
 * A page: newest first unless `order` says otherwise, ties in time broken by id, one row more than
 * asked to know whether more exist. A sorted page or one at an offset skips by count.
 */
export function buildPageQuery(query: LogQuery): string {
  const id = quoteLogsQL(FIELD.id)
  let keys = `_time desc, ${id} desc`
  if (!isDefaultOrder(query.order)) {
    const { field, desc } = query.order!
    const dir = desc ? " desc" : ""
    keys = field === "time" ? `_time${dir}, ${id}${dir}` : `${quoteLogsQL(SORT_FIELD[field])}${dir}, _time desc, ${id} desc`
  }
  const offset = !pagesByCursor(query) && query.offset ? ` offset ${Math.floor(query.offset)}` : ""
  return `${buildFilter(query)} | sort by (${keys})${offset} limit ${query.limit + 1}`
}

/** Whole seconds, as LogsQL writes a duration. */
function seconds(ms: number): string {
  return `${Math.max(1, Math.round(ms / 1000))}s`
}

/** Events per level and time slice, one row each: `{ "_time": "…", "severity_text": "info", "n": "12" }`. */
export function buildHistogramQuery(query: LogHistogramQuery): string {
  return `${buildFilter(query)} | stats by (_time:${seconds(query.stepMs)}, ${quoteLogsQL(FIELD.level)}) count() as n`
}

/** How many events match, as one row `{ "total": "45" }`. */
export function buildCountQuery(query: Omit<LogQuery, "limit" | "cursor" | "order" | "offset">): string {
  return `${buildFilter(query)} | stats count() as total`
}

const JSON_LIKE = /^(?:-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|[[{][\s\S]*)$/

/** VictoriaLogs returns every value as a string; numbers, booleans and JSON come back typed. */
export function parseValue(value: string): unknown {
  if (!JSON_LIKE.test(value)) return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

function toNumber(value: string | undefined): number | null {
  if (value === undefined || value === "") return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

export function rowToEvent(row: Record<string, string>): LogEvent {
  const attributes: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(row)) {
    if (key.startsWith(FIELD.attr)) attributes[key.slice(FIELD.attr.length)] = parseValue(value)
  }
  return {
    id: row[FIELD.id] ?? "",
    time: row._time ?? "",
    level: row.severity_text ?? "",
    event: row[FIELD.name] ?? "",
    message: row._msg ?? "",
    source: row[FIELD.source] || null,
    instance_id: row[FIELD.instance] || null,
    run_id: row[FIELD.run] || null,
    status: row[FIELD.status] || null,
    duration_ms: toNumber(row[FIELD.duration]),
    attributes,
  }
}
