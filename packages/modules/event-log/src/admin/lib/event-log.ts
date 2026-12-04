import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { sdk } from "./sdk"
import type {
  AdminLogHistogramResponse,
  AdminLogListResponse,
  AdminLogSchemaResponse,
  AdminLogResponse,
  AdminLogStoragesResponse,
  AdminLogStorageTestResponse,
} from "../../types/http"
import type { LogEvent } from "../../types"

export const EVENT_LOG_QUERY_KEY = "gorgo-event-log"

/** A filter on a facet attribute: exact values, or a numeric range such as `{ gt: 0 }`. */
export type EventLogAttributeFilter = string | string[] | { gt?: number; gte?: number; lt?: number; lte?: number }

export type EventLogQuery = {
  source?: string[]
  level?: string[]
  event?: string[]
  attr?: Record<string, EventLogAttributeFilter>
  run_id?: string
  /** `order:<id>`: the order's history, its events and those of its cart, payments and the rest. */
  related?: string
  /** One instance of a source; `""` for the events written without one. */
  instance?: string
  finished?: "true"
  q?: string
  start?: string
  end?: string
  storage?: string
  cursor?: string
  /** `time`, `source`, `level` or `event`, `-` in front for descending. Absent for newest first. */
  order?: string
  offset?: number
  limit: number
}

/** The filters of a query, without its page: what the chart, the stream and an export take. */
export type EventLogFilter = Omit<EventLogQuery, "cursor" | "order" | "offset" | "limit">

export function filterOf(query: EventLogQuery): EventLogFilter {
  const { cursor: _cursor, order: _order, offset: _offset, limit: _limit, ...filter } = query
  return filter
}

/**
 * The journal, read through the backend: storage keys never reach the browser. A page stays as it
 * was read; new events are counted by `useLiveEvents` and read on request, so rows never move
 * under the reader.
 */
/**
 * Delivery is at least once, so a storage can hold the same event more than once. The table keys
 * rows by id, and React leaves stale rows behind when two share a key, so a copy is shown once.
 */
export function uniqueEvents<T extends { id: string }>(events: T[]): T[] {
  const seen = new Set<string>()
  return events.filter((event) => !seen.has(event.id) && !!seen.add(event.id))
}

export function useEventLog(query: EventLogQuery, enabled = true) {
  return useQuery({
    queryKey: [EVENT_LOG_QUERY_KEY, "list", query],
    queryFn: async () => {
      const response = await sdk.client.fetch<AdminLogListResponse>("/admin/event-log", { query })
      return { ...response, events: uniqueEvents(response.events) }
    },
    placeholderData: keepPreviousData,
    staleTime: 5_000,
    refetchOnWindowFocus: false,
    enabled,
  })
}

/** The deepest `offset` the list route accepts. */
const MAX_OFFSET = 100_000

/** One row of the table: the event once its page has come, `undefined` while it loads. */
export type EventLogRow = { index: number; event: LogEvent | undefined }

/**
 * The table's events by position, for a list whose height is known before its rows are.
 *
 * The first page brings `count`, and the table is that tall from the start: its scrollbar is the
 * final one. Every other page is read by its offset when the view reaches it (`showRange`), so a
 * jump to the middle reads the middle, not every page above it. The period ends at a fixed moment,
 * so newer events do not shift what an offset points to.
 *
 * A storage that cannot count answers `count: null`; then the list is as long as what was read,
 * plus one page while the last page read has a next one.
 *
 * Copies of an event stay in their place: delivery is at least once, `count` counts them too, and
 * dropping one would move every row below it off its page.
 */
export function useEventLogRows(query: Omit<EventLogQuery, "offset" | "cursor">) {
  const limit = query.limit ?? 50
  const client = useQueryClient()
  const key = (offset: number) => [EVENT_LOG_QUERY_KEY, "page", query, offset] as const
  const read = (offset: number) => () =>
    sdk.client.fetch<AdminLogListResponse>("/admin/event-log", { query: { ...query, offset: offset || undefined, limit } })

  const first = useQuery({
    queryKey: key(0),
    queryFn: read(0),
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })

  // The pages around the view; the table reports it once the scroll settles.
  const [range, setRange] = useState<[number, number]>([0, 0])
  const queryKey = JSON.stringify(query)
  useEffect(() => setRange([0, 0]), [queryKey])
  const offsets = useMemo(() => {
    const from = Math.max(0, Math.floor(range[0] / limit) - 1)
    const to = Math.min(Math.floor(MAX_OFFSET / limit), Math.floor(range[1] / limit) + 1)
    const list: number[] = []
    for (let page = from; page <= to; page++) if (page > 0) list.push(page * limit)
    return list
  }, [range, limit])

  const pages = useQueries({
    queries: offsets.map((offset) => ({
      queryKey: key(offset),
      queryFn: read(offset),
      staleTime: Infinity,
      refetchOnWindowFocus: false,
      enabled: first.data?.state === "ok",
    })),
  })

  const page = (offset: number) =>
    offset === 0 ? first.data : client.getQueryData<AdminLogListResponse>(key(offset))

  // How far a storage that cannot count has been read: the deepest page and whether more follow.
  const known = useMemo(() => {
    let end = first.data?.events.length ?? 0
    let more = !!first.data?.next
    for (const [i, result] of pages.entries()) {
      if (!result.data || offsets[i] < end - limit) continue
      if (offsets[i] + result.data.events.length >= end) {
        end = offsets[i] + result.data.events.length
        more = !!result.data.next
      }
    }
    return { end, more }
  }, [first.data, pages, offsets, limit])

  const counted = first.data?.state === "ok" ? first.data.count : null
  const cap = MAX_OFFSET + limit
  const total = first.data?.state !== "ok"
    ? 0
    : counted !== null
      ? Math.min(counted, cap)
      : Math.min(known.end + (known.more ? limit : 0), cap)
  // More match, but the list stops at the deepest offset the route accepts.
  const cut = counted !== null ? counted > cap : known.more && total >= cap

  // The rows around the view, in order; the table renders only these.
  const rows = useMemo(() => {
    const from = offsets.length ? Math.max(0, offsets[0] - limit) : 0
    const to = Math.min(total, (offsets.length ? offsets[offsets.length - 1] : 0) + limit)
    const list: EventLogRow[] = []
    for (let index = from; index < to; index++) {
      const offset = Math.floor(index / limit) * limit
      list.push({ index, event: page(offset)?.events[index - offset] })
    }
    return list
    // `pages` changes when a page comes, which is when `page()` answers differently.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offsets, total, limit, first.data, pages])

  // The same range again changes nothing, so a page arriving does not ask for itself once more.
  const showRange = useCallback(
    (from: number, to: number) => setRange((prev) => (prev[0] === from && prev[1] === to ? prev : [from, to])),
    []
  )
  const isFetching = first.isFetching || pages.some((result) => result.isFetching)
  // A storage that cannot count: the end of the list is not known until the last page is read.
  const complete = counted !== null || !known.more
  return { first: first.data, total, rows, cut, complete, isLoading: first.isLoading, isFetching, showRange }
}

/** Events per level over the period of `filter`, for the chart above the table. */
export function useLogHistogram(filter: EventLogFilter, enabled = true) {
  return useQuery({
    queryKey: [EVENT_LOG_QUERY_KEY, "histogram", filter],
    queryFn: () => sdk.client.fetch<AdminLogHistogramResponse>("/admin/event-log/histogram", { query: filter }),
    placeholderData: keepPreviousData,
    staleTime: 5_000,
    refetchOnWindowFocus: false,
    enabled,
  })
}

const RECONNECT_MAX_MS = 30_000

/**
 * Listens to `GET /admin/event-log/stream` with `filter` and counts the events written since the
 * page was read, for the "N new events" bar. `reset` starts counting again, after the page is read
 * again. Only this server process's events reach the stream.
 */
export function useLiveEvents(filter: EventLogFilter, enabled: boolean): { count: number; connected: boolean; reset: () => void } {
  const [ids, setIds] = useState<string[]>([])
  const [connected, setConnected] = useState(false)
  const signature = JSON.stringify(filter)

  useEffect(() => {
    setIds([])
    if (!enabled) return
    // The stream adds events as they are written: an end in the past would never match.
    const { start, end: _end, ...rest } = filter
    let stopped = false
    let abort: (() => void) | undefined

    const run = async () => {
      let attempt = 0
      while (!stopped) {
        try {
          const response = await sdk.client.fetchStream("/admin/event-log/stream", { query: { ...rest, start } })
          abort = response.abort
          for await (const message of response.stream) {
            if (stopped) break
            if (message.event === "ready") {
              attempt = 0
              setConnected(true)
            } else if (message.event === "log" && message.data) {
              const event = JSON.parse(message.data) as LogEvent
              setIds((current) => (current.includes(event.id) ? current : [...current, event.id]))
            }
          }
        } catch {
          // Dropped or refused: wait and connect again.
        }
        setConnected(false)
        if (stopped) break
        await new Promise((resolve) => setTimeout(resolve, Math.min(RECONNECT_MAX_MS, 1000 * 2 ** attempt++)))
      }
    }
    run()
    return () => {
      stopped = true
      abort?.()
      setConnected(false)
    }
    // `signature` stands for `filter`, which is a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, signature])

  return { count: ids.length, connected: enabled && connected, reset: () => setIds([]) }
}

/** One event by id, for a card opened from a link rather than from the table. */
export function useLogEvent(id: string | undefined, storage: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [EVENT_LOG_QUERY_KEY, "event", id, storage],
    queryFn: () =>
      sdk.client.fetch<AdminLogResponse>(`/admin/event-log/${id}`, { query: storage ? { storage } : {} }),
    enabled: !!id && enabled,
    retry: false,
  })
}

/**
 * The events of the same source right before and after `event`, oldest first, with the event
 * itself: what happened around it.
 */
export function useEventContext(event: LogEvent | undefined, storage: string | undefined, around = 2) {
  return useQuery({
    queryKey: [EVENT_LOG_QUERY_KEY, "context", event?.id, storage],
    enabled: !!event,
    staleTime: 30_000,
    queryFn: async () => {
      const base = {
        ...(event!.source ? { source: [event!.source] } : {}),
        ...(storage ? { storage } : {}),
        limit: around + 1,
      }
      const [before, after] = await Promise.all([
        sdk.client.fetch<AdminLogListResponse>("/admin/event-log", { query: { ...base, end: event!.time } }),
        sdk.client.fetch<AdminLogListResponse>("/admin/event-log", { query: { ...base, start: event!.time, order: "time" } }),
      ])
      const others = (list: LogEvent[]) => uniqueEvents(list.filter((e) => e.id !== event!.id)).slice(0, around)
      return [...others(before.events).reverse(), event!, ...others(after.events)]
    },
  })
}

export function useLogStorages() {
  return useQuery({
    queryKey: [EVENT_LOG_QUERY_KEY, "storages"],
    queryFn: () => sdk.client.fetch<AdminLogStoragesResponse>("/admin/event-log/storages"),
    staleTime: 10_000,
    refetchInterval: 30_000,
  })
}

/** "Check storage": up to ten seconds, while the storage makes the test event searchable. */
export function useTestStorage() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      sdk.client.fetch<AdminLogStorageTestResponse>(`/admin/event-log/storages/${encodeURIComponent(id)}/send-test`, {
        method: "POST",
      }),
    onSettled: () => client.invalidateQueries({ queryKey: [EVENT_LOG_QUERY_KEY, "storages"] }),
  })
}

/** At most this many rows go into one export. */
export const EXPORT_LIMIT = 10_000
const EXPORT_PAGE = 100

const CSV_COLUMNS = ["time", "level", "source", "instance_id", "event", "message", "run_id", "status", "duration_ms", "id"] as const

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return ""
  const text = typeof value === "string" ? value : JSON.stringify(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function eventsToCsv(events: LogEvent[]): string {
  const header = [...CSV_COLUMNS, "attributes"].join(",")
  const rows = events.map((event) =>
    [...CSV_COLUMNS.map((key) => csvCell(event[key])), csvCell(Object.keys(event.attributes ?? {}).length ? event.attributes : "")].join(",")
  )
  return [header, ...rows].join("\r\n")
}

function saveFile(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Every event of `query`, in its order, up to `EXPORT_LIMIT`, as a JSON or CSV file. Reads page by
 * page through the route the table uses. Returns how many were saved and whether more matched.
 */
export async function exportEvents(query: EventLogQuery, format: "json" | "csv"): Promise<{ saved: number; cut: boolean }> {
  const events: LogEvent[] = []
  let cut = false
  for (let offset = 0; offset < EXPORT_LIMIT; offset += EXPORT_PAGE) {
    const page = await sdk.client.fetch<AdminLogListResponse>("/admin/event-log", {
      query: { ...query, cursor: undefined, offset: offset || undefined, limit: EXPORT_PAGE },
    })
    events.push(...page.events)
    if (!page.next) break
    if (offset + EXPORT_PAGE >= EXPORT_LIMIT) cut = true
  }
  const unique = uniqueEvents(events)
  // Local time, as the table shows it: the file is named for when it was saved on this computer.
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  const name = `event-log-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`
  if (format === "json") saveFile(`${name}.json`, JSON.stringify(unique, null, 2), "application/json")
  else saveFile(`${name}.csv`, eventsToCsv(unique), "text/csv")
  return { saved: unique.length, cut }
}

/**
 * "Nov 16, 16:30:53", with the year when it is not this one, and milliseconds when `ms`: the time
 * column and the run filter, where events of one second must stay apart.
 */
export function useLogTime(): (iso: string, options?: { ms?: boolean }) => string {
  const { i18n } = useTranslation()
  return (iso, options) => {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return iso
    return new Intl.DateTimeFormat(i18n.language, {
      ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      ...(options?.ms ? { fractionalSecondDigits: 3 } : {}),
    }).format(date)
  }
}

/** "2 minutes ago", "3 hours ago", "in 1 day". */
export function useRelativeTime(): (iso: string) => string {
  const { i18n } = useTranslation()
  return (iso) => {
    const diff = new Date(iso).getTime() - Date.now()
    if (Number.isNaN(diff)) return ""
    const format = new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" })
    const abs = Math.abs(diff)
    if (abs < 60_000) return format.format(Math.round(diff / 1000), "second")
    if (abs < 3_600_000) return format.format(Math.round(diff / 60_000), "minute")
    if (abs < 86_400_000) return format.format(Math.round(diff / 3_600_000), "hour")
    return format.format(Math.round(diff / 86_400_000), "day")
  }
}

/** "2 min 11 s", "1 h 4 min", "850 ms". */
export function useLogDuration(): (ms: number) => string {
  const { t } = useTranslation()
  return (ms) => {
    if (ms < 1000) return t("eventLog.duration.ms", { ms: Math.round(ms) })
    const total = Math.round(ms / 1000)
    const h = Math.floor(total / 3600)
    const m = Math.floor((total % 3600) / 60)
    const s = total % 60
    if (h) return t("eventLog.duration.hm", { h, m })
    if (m) return t("eventLog.duration.minSec", { m, s })
    return t("eventLog.duration.s", { s })
  }
}

type IntegrationList = { integrations?: { identifier: string; display_name: string }[] }

/**
 * Readable names of sources. Integrations are named by the integration module, asked over HTTP so
 * this plugin works without it; other sources by the label their writer gave, else a plugin source
 * shows its package and the merchant's code reads "App".
 */
export function useSourceNames(): { name: (source: string | null) => string; integrations: { value: string; label: string }[] } {
  const { t } = useTranslation()
  const { data } = useQuery({
    queryKey: [EVENT_LOG_QUERY_KEY, "integration-names"],
    queryFn: () =>
      sdk.client.fetch<IntegrationList>("/admin/integrations", { query: { limit: 1000 } }).catch(() => ({}) as IntegrationList),
    staleTime: 5 * 60_000,
    retry: false,
  })
  // The same query as `useLogSchema`, so the cache is shared; not imported from there, which imports this file.
  const { data: schema } = useQuery({
    queryKey: [EVENT_LOG_QUERY_KEY, "schema"],
    queryFn: () => sdk.client.fetch<AdminLogSchemaResponse>("/admin/event-log/schema"),
    staleTime: 5 * 60_000,
  })
  return useMemo(() => {
    // A writer's label is its name or an i18n key of it; a name has no translation and stays as is.
    const names: Record<string, string> = Object.fromEntries(
      Object.entries(schema?.labels ?? {}).map(([source, label]) => [source, t(label, { defaultValue: label, nsSeparator: false })])
    )
    const integrations: { value: string; label: string }[] = []
    for (const item of data?.integrations ?? []) {
      const source = `integration:${item.identifier}`
      if (names[source]) continue
      // The integration module keeps its providers' texts in its own `gorgo` namespace.
      names[source] = t(item.display_name, { ns: ["gorgo", "translation"], defaultValue: item.identifier })
      integrations.push({ value: source, label: names[source] })
    }
    const name = (source: string | null) => {
      if (!source) return "—"
      if (names[source]) return names[source]
      if (source === "app") return t("eventLog.sources.app")
      if (source === "medusa") return "Medusa"
      return source.replace(/^(integration|plugin):/, "")
    }
    return { name, integrations }
  }, [data, schema, t])
}
