import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ArrowDownTray, ArrowPath, ArrowUpMini, DocumentText, Link as LinkIcon } from "@medusajs/icons"
import {
  Badge,
  Button,
  Container,
  DataTable,
  DropdownMenu,
  Heading,
  IconButton,
  Label,
  Switch,
  Text,
  Tooltip,
  createDataTableColumnHelper,
  createDataTableFilterHelper,
  toast,
  useDataTable,
  type DataTableFilteringState,
} from "@medusajs/ui"
import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useRef, useState, type ReactElement } from "react"
import { useTranslation } from "react-i18next"
import { useSearchParams } from "react-router-dom"
import {
  EVENT_LOG_QUERY_KEY,
  exportEvents,
  filterOf,
  useEventLog,
  useEventLogRows,
  useLiveEvents,
  useLogHistogram,
  useLogStorages,
  useLogTime,
  useRelativeTime,
  useSourceNames,
  useTestStorage,
  type EventLogAttributeFilter,
  type EventLogQuery,
} from "../../../lib/event-log"
import { useEventPresenter } from "../../../lib/log-schema"
import { periodRange, readPeriod, widerPeriod, type PeriodKey } from "../../../lib/period"
import { LogEventDrawer, type EventFilterKind } from "../../../components/event-log/log-event-drawer"
import { LevelText } from "../../../components/event-log/level-text"
import { LogHistogram } from "../../../components/event-log/histogram"
import { PeriodPicker, QuickFilter } from "../../../components/event-log/toolbar-controls"
import { EventLogBanners } from "../../../components/event-log/storages"
import { StorageMenu, StoragesDrawer } from "../../../components/event-log/storages-drawer"
import { NoEventsYet, NoMatches, NotConfigured, StorageUnavailable } from "../../../components/event-log/empty-states"
import { VirtualLogTable, VirtualLogTableSkeleton } from "../../../components/event-log/virtual-table"
import { IntegrationEventLogWidget } from "../../../components/integration-widget/integration-widget"
import { registerIntegrationEventLogSlot } from "../../../lib/integration-slot"
import type { EventAttributeType } from "../../../../lib/journal/event-catalog"
import type { LogEvent } from "../../../../types"

const PAGE_SIZE = 50
/** The message takes what the fixed columns leave. */
// The level fits its longest name, Russian "Предупреждение"; 110 cut it.
const COLUMN_WIDTHS = { time: 190, source: 240, level: 150, event: 260 }
const LEVELS = ["debug", "info", "warn", "error"] as const
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/

/** Search params the page keeps its state in, so every view is a link. */
const P = {
  source: "source",
  level: "level",
  event: "event",
  run: "run_id",
  /** `order:<id>`: the order's history, from the order's page. */
  related: "related",
  instance: "instance",
  q: "q",
  start: "start",
  end: "end",
  period: "period",
  live: "live",
  order: "order",
  storage: "storage",
  open: "event_id",
} as const

/** Columns the table sorts by; the API sorts by the same ones. Newest first by default. */
const SORTABLE = ["time", "source", "level", "event"] as const
const DEFAULT_SORTING = { id: "time", desc: true }
/** How long Live at the top waits for more events before it reads the page again. */
const FOLLOW_DELAY_MS = 500
/** A run reads like a story, from its start. */
const RUN_SORTING = { id: "time", desc: false }

const validOrder = (value: string | null) =>
  value && (SORTABLE as readonly string[]).includes(value.replace(/^-/, "")) ? value : ""

/** The table's sorting for the `order` in the URL. */
function sortingFromOrder(order: string, fallback: { id: string; desc: boolean }): { id: string; desc: boolean } {
  return order ? { id: order.replace(/^-/, ""), desc: order.startsWith("-") } : fallback
}

/** The `order` for the table's sorting. Empty for the default, so the URL stays short. */
function orderFromSorting(sorting: { id: string; desc: boolean } | null | undefined, fallback: { id: string; desc: boolean }): string {
  if (!sorting || (sorting.id === fallback.id && sorting.desc === fallback.desc)) return ""
  return validOrder(`${sorting.desc ? "-" : ""}${sorting.id}`)
}

/** The API's `order` for a sorting. */
const apiOrder = (sorting: { id: string; desc: boolean }) =>
  sorting.id === DEFAULT_SORTING.id && sorting.desc === DEFAULT_SORTING.desc ? undefined : `${sorting.desc ? "-" : ""}${sorting.id}`

/** URL params of facet filters: `attr.problems=gt:0`, `attr.reason=interrupted`. */
const ATTR_PARAM = "attr."
/** Their ids in the table's filter state. */
const ATTR_FILTER = "attr:"

type Facets = Record<string, EventAttributeType>

const NUMERIC: readonly EventAttributeType[] = ["count", "number", "duration", "bytes"]
const RANGE = /^(gt|gte|lt|lte):(-?\d+(?:\.\d+)?)$/

/** A facet's URL value as the table's filter value: a number filter holds `3` or `{ $gt: 0 }`. */
function attrFromUrl(raw: string, type: EventAttributeType): unknown {
  if (!NUMERIC.includes(type)) return raw
  const range = RANGE.exec(raw)
  if (range) return { [`$${range[1]}`]: Number(range[2]) }
  const n = Number(raw)
  return raw.trim() !== "" && Number.isFinite(n) ? n : undefined
}

/** The table's filter value back as URL values: several for a multiselect, one otherwise. */
function attrToUrl(value: unknown, type: EventAttributeType): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string" && v.trim() !== "")
  const single = attrToUrlValue(value, type)
  return single === undefined ? [] : [single]
}

function attrToUrlValue(value: unknown, type: EventAttributeType): string | undefined {
  if (NUMERIC.includes(type)) {
    if (typeof value === "number" && Number.isFinite(value)) return String(value)
    if (value && typeof value === "object") {
      const [op, n] = Object.entries(value as Record<string, unknown>)[0] ?? []
      if (op && typeof n === "number" && Number.isFinite(n)) return `${op.replace(/^\$/, "")}:${n}`
    }
    return undefined
  }
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}

/** URL values as the API's `attr[...]`: a range object, the exact value, or any of several. */
function attrToQuery(raws: string[], type: EventAttributeType): EventLogAttributeFilter | undefined {
  if (raws.length > 1) return raws
  if (!raws.length) return undefined
  const value = attrFromUrl(raws[0], type)
  if (value === undefined) return undefined
  if (typeof value === "object") {
    const [op, n] = Object.entries(value as Record<string, number>)[0]
    return { [op.slice(1)]: n }
  }
  return String(value)
}

/**
 * The filters shown as chips under the bar: event, run, instance and the facets. Source, level and
 * the period have their own controls in the bar and are not chips.
 */
function readFilters(params: URLSearchParams, facets: Facets, multiple: Record<string, boolean>): DataTableFilteringState {
  const state: DataTableFilteringState = {}
  const events = params.getAll(P.event)
  if (events.length) state.event = events
  if (params.get(P.run)) state.run_id = params.get(P.run)
  // The chip shows the order's id; the URL keeps the kind in front of it.
  const related = params.get(P.related)?.replace(/^order:/, "")
  if (related) state.related = related
  if (params.get(P.instance)) state.instance = params.get(P.instance)
  for (const [key, type] of Object.entries(facets)) {
    const raws = params.getAll(ATTR_PARAM + key)
    // A facet offered as a choice keeps a list, even of one value, so the multiselect shows it.
    if (multiple[key]) {
      if (raws.length) state[ATTR_FILTER + key] = raws
      continue
    }
    const value = raws.length ? attrFromUrl(raws[0], type) : undefined
    if (value !== undefined) state[ATTR_FILTER + key] = value
  }
  return state
}

function writeFilters(params: URLSearchParams, state: DataTableFilteringState, facets: Facets): URLSearchParams {
  const next = new URLSearchParams(params)
  // Any filter change starts over from the first page.
  // An empty `instance` (the events without one) comes from the integration page and has no
  // chip to show it, so it stays.
  const keepNoInstance = next.get(P.instance) === ""
  const hadRun = !!next.get(P.run)
  for (const key of [P.event, P.run, P.instance, P.related]) next.delete(key)
  if (keepNoInstance) next.set(P.instance, "")
  for (const key of [...next.keys()]) if (key.startsWith(ATTR_PARAM)) next.delete(key)
  // A multiselect when the catalogs name events, a text field when nobody declared any.
  const events = Array.isArray(state.event) ? (state.event as string[]) : [state.event as string | undefined]
  for (const event of events) if (typeof event === "string" && event.trim()) next.append(P.event, event.trim())
  for (const [key, type] of Object.entries(facets)) {
    for (const value of attrToUrl(state[ATTR_FILTER + key], type)) next.append(ATTR_PARAM + key, value)
  }
  if (typeof state.run_id === "string" && state.run_id.trim()) {
    next.set(P.run, state.run_id.trim())
    // The run sets the time: the period and Live wait until it is removed.
    next.delete(P.live)
  } else if (hadRun) {
    next.delete(P.order)
  }
  if (typeof state.instance === "string" && state.instance.trim()) next.set(P.instance, state.instance.trim())
  if (typeof state.related === "string" && state.related.trim()) next.set(P.related, `order:${state.related.trim()}`)
  return next
}

/** A filter just picked from the menu has no value yet; the URL cannot hold it, so it waits in state. */
function isEmptyFilter(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return true
  if (Array.isArray(value)) return value.length === 0
  if (typeof value === "object") return Object.values(value as object).every((v) => v === undefined || v === "")
  return false
}

/** What a filter starts with when picked from the menu, as the UI kit's own menu does. */
const EMPTY_FILTER: Record<string, unknown> = { select: [], multiselect: [], string: "" }

const columnHelper = createDataTableColumnHelper<LogEvent>()
const filterHelper = createDataTableFilterHelper<LogEvent>()

/**
 * Settings → Event log: what plugins and store code did, read from the default storage (or the one
 * picked) through the backend. The period, the quick filters and the search sit in the bar above
 * a chart of the volume by level; everything else is "Add filter". All state lives in the URL, so
 * the link from an integration's page opens it filtered. In Live new events are counted, not
 * inserted: the rows being read never move.
 */
const EventLogPage = () => {
  const { t, i18n } = useTranslation()
  const number = useMemo(() => new Intl.NumberFormat(i18n.language), [i18n.language])
  const client = useQueryClient()
  const time = useLogTime()
  const ago = useRelativeTime()
  const present = useEventPresenter()
  const facets = present.facets
  // Facets whose catalogs list `values` are a multiselect; their URL params may repeat.
  const multiple = useMemo(
    () => Object.fromEntries(Object.keys(facets).map((key) => [key, present.facetValues(key).length > 0])),
    [facets, present.facetValues]
  )
  const [params, setParams] = useSearchParams()
  // `?storages=1` opens the storages drawer: the integration page links here when a storage is down.
  const [storagesOpen, setStoragesOpen] = useState(() => params.get("storages") === "1")
  // A sliding period ends at this moment. It moves on a refresh, a new period or "Back to top", not on its own.
  const [now, setNow] = useState(() => Date.now())

  const [pendingFilters, setPendingFilters] = useState<DataTableFilteringState>({})
  const filtering = useMemo(
    () => ({ ...pendingFilters, ...readFilters(params, facets, multiple) }),
    [params, pendingFilters, facets, multiple]
  )
  // Once the URL has a change, only filters still without a value wait here.
  const paramsKey = params.toString()
  useEffect(() => {
    setPendingFilters((pending) => {
      const empty = Object.entries(pending).filter(([, value]) => isEmptyFilter(value))
      return empty.length === Object.keys(pending).length ? pending : Object.fromEntries(empty)
    })
  }, [paramsKey])
  const period = readPeriod(params)
  const runView = period.kind === "run"
  const live = params.get(P.live) === "1" && !runView
  const search = params.get(P.q) ?? ""
  const fallbackSorting = runView ? RUN_SORTING : DEFAULT_SORTING
  const order = validOrder(params.get(P.order))
  const sorting = sortingFromOrder(order, fallbackSorting)
  const storage = params.get(P.storage) ?? undefined
  const openId = params.get(P.open) ?? undefined
  const sources = useSourceNames()
  const { data: storages } = useLogStorages()
  const test = useTestStorage()

  const attr: Record<string, EventLogAttributeFilter> = {}
  for (const [key, type] of Object.entries(facets)) {
    const value = attrToQuery(params.getAll(ATTR_PARAM + key), type)
    if (value !== undefined) attr[key] = value
  }

  const range = periodRange(period, now)
  const query: EventLogQuery = {
    source: params.getAll(P.source),
    level: params.getAll(P.level),
    event: params.getAll(P.event),
    attr: Object.keys(attr).length ? attr : undefined,
    run_id: params.get(P.run) ?? undefined,
    related: params.get(P.related) ?? undefined,
    instance: params.get(P.instance) ?? undefined,
    q: search || undefined,
    start: range.start,
    end: range.end,
    storage,
    order: apiOrder(sorting),
    limit: PAGE_SIZE,
  }
  const { first: data, total, rows, cut, complete, isLoading, isFetching, showRange } = useEventLogRows(query)
  // The rows around the view that have come; each keeps its position as its row id.
  const loaded = useMemo(() => rows.filter((row) => !!row.event), [rows])
  const events = useMemo(() => loaded.map((row) => row.event!), [loaded])
  const histogram = useLogHistogram(filterOf(query), !runView)
  const fresh = useLiveEvents(filterOf(query), live)
  // Whether the first row of the table is in view; nothing is scrolled while the table is not shown.
  const [atTop, setAtTop] = useState(true)

  const state = data?.state
  const hasFilters =
    !!query.source?.length || !!query.level?.length || !!query.event?.length || !!query.run_id || !!query.related || !!query.instance ||
    !!query.q || !!query.attr
  const empty = !isLoading && state === "ok" && total === 0
  // When nothing matches: does anything match outside the period, and is there anything at all.
  const { start: _s, end: _e, order: _order, ...unbounded } = query
  const lastMatch = useEventLog({ ...unbounded, limit: 1 }, empty && !runView)
  const anything = useEventLog({ storage, limit: 1 }, empty)

  // Sources seen on the pages read so far, kept while filtering so a picked source stays in the list.
  const seenSources = useRef(new Set<string>())
  for (const event of events) if (event.source) seenSources.current.add(event.source)

  // Sources the filter offers: every integration, every source that declared a catalog, and the ones seen.
  const sourceOptions = useMemo(() => {
    const options = new Map(sources.integrations.map((o) => [o.value, o.label]))
    for (const source of Object.keys(present.catalogs)) if (!options.has(source)) options.set(source, sources.name(source))
    for (const source of seenSources.current) if (!options.has(source)) options.set(source, sources.name(source))
    for (const source of params.getAll(P.source)) if (!options.has(source)) options.set(source, sources.name(source))
    return [...options].map(([value, label]) => ({ value, label }))
  }, [sources, present.catalogs, params, events])

  // Navigating with an unchanged URL is not free: it would drop the filters still waiting for a value.
  const update = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params)
    change(next)
    if (next.toString() !== params.toString()) setParams(next)
  }

  const refresh = () => {
    setNow(Date.now())
    fresh.reset()
    client.invalidateQueries({ queryKey: [EVENT_LOG_QUERY_KEY] })
  }

  // Live at the top of the newest-first table shows new events as they come. Scrolled down, sorted
  // another way or with a card open, they are counted in the bar, so the rows being read don't move.
  const follow = live && (atTop || !total) && sorting.id === DEFAULT_SORTING.id && sorting.desc && !openId
  const pending = follow && fresh.count > 0
  useEffect(() => {
    if (!pending) return
    // A burst of events is read once.
    const timer = setTimeout(refresh, FOLLOW_DELAY_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending])

  const setPeriodPreset = (key: PeriodKey) => {
    setNow(Date.now())
    update((next) => {
      for (const k of [P.start, P.end, P.live]) next.delete(k)
      if (key === "24h") next.delete(P.period)
      else next.set(P.period, key)
    })
  }
  const setCustomRange = (start: string | undefined, end: string | undefined) =>
    update((next) => {
      for (const k of [P.period, P.live, P.start, P.end]) next.delete(k)
      if (start) next.set(P.start, start)
      if (end) next.set(P.end, end)
    })
  const setLive = (on: boolean) => {
    setNow(Date.now())
    fresh.reset()
    update((next) => {
      if (on) {
        next.set(P.live, "1")
        // Live runs up to now: a custom range ends in the past.
        next.delete(P.start)
        next.delete(P.end)
      } else next.delete(P.live)
    })
  }
  const setValues = (key: string, values: string[]) =>
    update((next) => {
      next.delete(key)
      // An instance belongs to its source.
      if (key === P.source) next.delete(P.instance)
      for (const value of values) next.append(key, value)
    })
  const clearFilters = () => {
    setPendingFilters({})
    update((next) => {
      for (const key of [P.source, P.level, P.event, P.run, P.related, P.instance, P.q, P.order]) next.delete(key)
      for (const key of [...next.keys()]) if (key.startsWith(ATTR_PARAM)) next.delete(key)
    })
  }
  const backToTop = () => {
    setNow(Date.now())
    fresh.reset()
    client.invalidateQueries({ queryKey: [EVENT_LOG_QUERY_KEY] })
    document.querySelector("main")?.scrollTo?.({ top: 0, behavior: "smooth" })
  }

  const copyPageLink = () =>
    navigator.clipboard
      .writeText(window.location.href)
      .then(() => toast.success(t("eventLog.page.linkCopied")))
      .catch(() => undefined)

  const runExport = (format: "json" | "csv") => {
    const id = toast.loading(t("eventLog.export.running"))
    exportEvents(query, format)
      .then(({ saved, cut }) =>
        toast.success(t("eventLog.export.done", { count: saved }), {
          id,
          description: cut ? t("eventLog.export.cut", { limit: 10_000 }) : undefined,
        })
      )
      .catch((error: Error) => toast.error(t("eventLog.export.failed"), { id, description: error.message }))
  }

  // A pasted event id opens its card.
  const openedFor = useRef<string>(undefined)
  useEffect(() => {
    if (!ULID.test(search) || openedFor.current === search) return
    if (events.length === 1 && events[0].id === search) {
      openedFor.current = search
      update((next) => next.set(P.open, search))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, events])

  const filters = useMemo(
    () => [
      present.eventOptions.length
        ? filterHelper.accessor("event", {
            type: "multiselect",
            label: t("eventLog.columns.event"),
            options: present.eventOptions,
          })
        : filterHelper.accessor("event", {
            type: "string",
            label: t("eventLog.columns.event"),
            placeholder: "exchange.finished",
          }),
      filterHelper.accessor("run_id", {
        type: "string",
        label: t("eventLog.event.run"),
        placeholder: "run_…",
      }),
      filterHelper.accessor("related" as keyof LogEvent, {
        type: "string",
        label: t("eventLog.event.related"),
        placeholder: "order_…",
      }),
      filterHelper.accessor("instance" as keyof LogEvent, {
        type: "string",
        label: t("eventLog.event.instance"),
        placeholder: "main",
      }),
      // Attributes the catalogs mark as `facet`. The helper is typed to the row's keys; these ids are not.
      ...Object.entries(facets).map(([key, type]) => {
        const id = (ATTR_FILTER + key) as keyof LogEvent
        const label = present.facetLabel(key)
        if (NUMERIC.includes(type)) return filterHelper.accessor(id, { type: "number", label, placeholder: "0" })
        const values = present.facetValues(key)
        if (values.length) return filterHelper.accessor(id, { type: "multiselect", label, options: values })
        if (type === "boolean") {
          return filterHelper.accessor(id, {
            type: "radio",
            label,
            options: [
              { label: t("eventLog.boolean.true"), value: "true" },
              { label: t("eventLog.boolean.false"), value: "false" },
            ],
          })
        }
        return filterHelper.accessor(id, { type: "string", label })
      }),
    ],
    [t, present.eventOptions, present.facetLabel, present.facetValues, facets]
  )

  const columns = useMemo(() => {
    // Every sortable column sorts the same way: the menu names the column, then the direction.
    const sortable = (label: string) => ({
      header: label,
      enableSorting: true,
      sortLabel: label,
      sortAscLabel: t("eventLog.sort.asc"),
      sortDescLabel: t("eventLog.sort.desc"),
    })
    return [
      columnHelper.accessor("time", {
        ...sortable(t("eventLog.columns.time")),
        cell: ({ row }) => (
          <Text size="small" leading="compact" className="text-ui-fg-subtle whitespace-nowrap">
            {time(row.original.time, { ms: runView })}
          </Text>
        ),
      }),
      columnHelper.accessor("source", {
        ...sortable(t("eventLog.columns.source")),
        cell: ({ row }) => (
          <span className="flex items-center gap-x-1.5 whitespace-nowrap">
            {sources.name(row.original.source)}
            {row.original.instance_id && (
              <Badge size="2xsmall" color="grey" className="font-mono">
                {row.original.instance_id}
              </Badge>
            )}
          </span>
        ),
      }),
      columnHelper.accessor("level", {
        ...sortable(t("eventLog.columns.level")),
        cell: ({ row }) => <LevelText level={row.original.level} />,
      }),
      columnHelper.accessor("event", {
        ...sortable(t("eventLog.columns.event")),
        cell: ({ row }) =>
          present.definition(row.original)?.label ? (
            <Text size="small" leading="compact" className="whitespace-nowrap">
              {present.label(row.original)}
            </Text>
          ) : (
            <Badge size="2xsmall" color="grey" className="font-mono">
              {row.original.event}
            </Badge>
          ),
      }),
      // One line, cut with a tooltip, like every other Admin table; the card shows it whole.
      columnHelper.accessor("message", {
        header: t("eventLog.columns.message"),
        cell: ({ row }) => present.message(row.original),
      }),
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, sources, time, runView, present.definition, present.label, present.message])

  // Filters not on yet, for the "Add filter" menu.
  const addable = filters.filter((filter) => !(filter.id in filtering))

  // `@medusajs/ui` swaps the filter bar, the filter menu and the search for skeletons while loading,
  // which unmounts an open filter after its first value. The table draws its own skeleton, so the
  // toolbar has one only before the first answer.
  const answered = useRef(false)
  if (!isLoading) answered.current = true

  const table = useDataTable({
    data: events,
    columns,
    filters,
    rowCount: total,
    isLoading: isLoading && !answered.current,
    getRowId: (_row, index) => String(loaded[index]?.index ?? index),
    onRowClick: (_e, row) => {
      // `@medusajs/ui` types `row` as the item, but passes the tanstack row.
      const item = (row as unknown as { original: LogEvent }).original
      update((next) => next.set(P.open, item.id))
    },
    filtering: {
      state: filtering,
      onFilteringChange: (next) => {
        // The whole state waits here until the URL carries it. Keeping only the empty ones left a
        // render with neither, where `@medusajs/ui` drops the filter bar and closes an open filter.
        const written = writeFilters(params, next, facets)
        if (written.toString() !== params.toString()) {
          setPendingFilters(next)
          setParams(written)
        } else {
          // Nothing reaches the URL, so nothing would clear the wait: keep only the empty ones.
          setPendingFilters(Object.fromEntries(Object.entries(next).filter(([, value]) => isEmptyFilter(value))))
        }
      },
    },
    search: {
      state: search,
      onSearchChange: (value) =>
        update((next) => {
              if (value) next.set(P.q, value)
          else next.delete(P.q)
        }),
    },
    // A new order reads from the top again.
    sorting: {
      state: sorting,
      onSortingChange: (value) =>
        update((next) => {
              const written = orderFromSorting(value, fallbackSorting)
          if (written) next.set(P.order, written)
          else next.delete(P.order)
        }),
    },
  })

  // The card walks the rows loaded so far.
  const openIndex = events.findIndex((event) => event.id === openId)
  const openRow = (index: number) => () => update((next) => next.set(P.open, events[index].id))

  const onFilter = (kind: EventFilterKind, value: string, event: LogEvent) => {
    setPendingFilters({})
    // A run is the whole run: the other filters, the period and live mode would hide part of it.
    if (kind === "run") {
      const next = new URLSearchParams()
      if (storage) next.set(P.storage, storage)
      next.set(P.run, value)
      setParams(next)
      return
    }
    update((next) => {
      next.delete(P.open)
      if (kind === "source") {
        next.delete(P.source)
        next.delete(P.instance)
        next.set(P.source, value)
      } else if (kind === "instance") {
        next.delete(P.source)
        if (event.source) next.set(P.source, event.source)
        next.set(P.instance, value)
      } else {
        next.delete(P.event)
        next.set(P.event, value)
      }
    })
  }

  const onShowAround = (event: LogEvent) => {
    setPendingFilters({})
    const at = new Date(event.time).getTime()
    const next = new URLSearchParams()
    if (storage) next.set(P.storage, storage)
    if (event.source) next.set(P.source, event.source)
    next.set(P.start, new Date(at - 60_000).toISOString())
    next.set(P.end, new Date(at + 60_000).toISOString())
    setParams(next)
  }

  const allStorages = storages?.storages ?? []
  const readable = allStorages.filter((s) => s.readable)
  const fallback = readable.find((s) => s.id !== (data?.storage ?? storage))
  const pickStorage = (id: string, isDefault: boolean) =>
    update((next) => {
      next.delete(P.open)
      if (isDefault) next.delete(P.storage)
      else next.set(P.storage, id)
    })

  const sendTest = () => {
    const target = readable.find((s) => s.id === (data?.storage ?? storage)) ?? readable[0]
    if (!target) return
    test.mutate(target.id, {
      onSuccess: (result) => {
        if (result.ok) refresh()
        else toast.error(t("eventLog.storages.check.broken"), { description: result.detail ?? undefined })
      },
    })
  }

  const noStorages = !!storages && !allStorages.length
  const unavailable = state === "rejected" || state === "unreachable"

  let body: ReactElement
  if (noStorages) body = <NotConfigured unstored={storages!.unstored} />
  else if (state === "not_configured") body = <NotConfigured unstored={0} readerMissing />
  else if (unavailable)
    body = (
      <StorageUnavailable
        state={state}
        storage={data?.storage ?? null}
        fallback={fallback?.id}
        onRetry={refresh}
        onFallback={fallback ? () => pickStorage(fallback.id, fallback.is_default) : undefined}
        onStorages={() => setStoragesOpen(true)}
      />
    )
  else if (empty && anything.data && !anything.data.events.length && !hasFilters) body = <NoEventsYet onTest={sendTest} testing={test.isPending} />
  else if (empty) {
    const last = lastMatch.data?.events[0]
    // A wider period helps only when these filters match something outside this one.
    const wider = runView || (lastMatch.data && !last) ? undefined : widerPeriod(period)
    body = (
      <NoMatches
        lastSeen={last ? ago(last.time) : undefined}
        wider={wider ? t(`eventLog.period.presets.${wider}`) : undefined}
        onWiden={wider ? () => setPeriodPreset(wider) : undefined}
        onClear={hasFilters ? clearFilters : undefined}
      />
    )
  } else if (!total) body = <VirtualLogTableSkeleton />
  else
    body = (
      <VirtualLogTable
        instance={table}
        widths={COLUMN_WIDTHS}
        total={total}
        onRange={showRange}
        onTopChange={setAtTop}
        resetKey={JSON.stringify(query)}
        footer={
          <div className="text-ui-fg-subtle txt-compact-small flex items-center justify-center gap-x-2 px-6 py-4">
            {!complete
              ? t("eventLog.page.loadingMore")
              : cut
                ? t("eventLog.page.limitReached", { shown: number.format(total), total: number.format(data?.count ?? total) })
                : t("eventLog.page.allShown", { count: total, formatted: number.format(total) })}
          </div>
        }
      />
    )

  return (
    <div className="flex w-full flex-col gap-y-3">
      <Container className="divide-y p-0">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex flex-col gap-1">
            <Heading level="h2">{t("eventLog.page.title")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {t("eventLog.page.subtitle")}
            </Text>
          </div>
          <div className="flex items-center gap-x-3">
            {!noStorages && (
              <div className="flex items-center gap-x-2">
                <Switch id="event-log-live" checked={live} disabled={runView} onCheckedChange={setLive} />
                <Label htmlFor="event-log-live" size="small" className={runView ? "text-ui-fg-disabled" : undefined}>
                  {t("eventLog.period.live")}
                </Label>
              </div>
            )}
            <StorageMenu current={data?.storage ?? storage} onPick={pickStorage} onManage={() => setStoragesOpen(true)} />
          </div>
        </div>

        {!noStorages && <EventLogBanners />}

        {!noStorages && !unavailable && state !== "not_configured" && !runView && (
          <LogHistogram
            data={histogram.data}
            isLoading={histogram.isLoading}
            live={period.kind === "preset"}
            onPickRange={setCustomRange}
          />
        )}

        <DataTable instance={table}>
          <DataTable.Toolbar
            className="flex flex-col items-start justify-between gap-2 md:flex-row md:items-center"
            translations={{ clearAll: t("actions.clearAll") }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <PeriodPicker
                period={period}
                live={live}
                onLive={() => setLive(true)}
                onPreset={setPeriodPreset}
                onCustom={setCustomRange}
              />
              <QuickFilter
                label={t("eventLog.columns.source")}
                options={sourceOptions}
                selected={params.getAll(P.source)}
                onChange={(values) => setValues(P.source, values)}
              />
              <QuickFilter
                label={t("eventLog.columns.level")}
                options={LEVELS.map((level) => ({ value: level, label: t(`eventLog.levels.${level}`) }))}
                selected={params.getAll(P.level)}
                onChange={(values) => setValues(P.level, values)}
              />
              {/* Medusa's own lists say "Add filter" in words; the UI kit's menu is a bare funnel icon. */}
              <DropdownMenu>
                <DropdownMenu.Trigger asChild disabled={!addable.length}>
                  <Button size="small" variant="secondary">
                    {t("filters.addFilter")}
                  </Button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content align="start" className="max-h-[300px] overflow-y-auto">
                  {addable.map((filter) => (
                    <DropdownMenu.Item
                      key={filter.id}
                      onClick={(e) => {
                        e.stopPropagation()
                        table.addFilter({ id: filter.id, value: EMPTY_FILTER[filter.type] ?? null })
                      }}
                    >
                      {filter.label}
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.Content>
              </DropdownMenu>
            </div>
            <div className="flex w-full items-center gap-x-2 md:w-auto">
              <DataTable.Search placeholder={t("eventLog.page.search")} />
              <Tooltip content={t("eventLog.page.refresh")}>
                <IconButton size="small" onClick={refresh} aria-label={t("eventLog.page.refresh")} isLoading={isFetching && !isLoading}>
                  <ArrowPath />
                </IconButton>
              </Tooltip>
              <Tooltip content={t("eventLog.page.copyLink")}>
                <IconButton size="small" onClick={copyPageLink} aria-label={t("eventLog.page.copyLink")}>
                  <LinkIcon />
                </IconButton>
              </Tooltip>
              <DropdownMenu>
                <Tooltip content={t("eventLog.export.title")}>
                  <DropdownMenu.Trigger asChild disabled={!events.length}>
                    <IconButton size="small" aria-label={t("eventLog.export.title")}>
                      <ArrowDownTray />
                    </IconButton>
                  </DropdownMenu.Trigger>
                </Tooltip>
                <DropdownMenu.Content align="end">
                  <DropdownMenu.Item onSelect={() => runExport("json")}>{t("eventLog.export.json")}</DropdownMenu.Item>
                  <DropdownMenu.Item onSelect={() => runExport("csv")}>{t("eventLog.export.csv")}</DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu>
            </div>
          </DataTable.Toolbar>

          {live && fresh.count > 0 && !follow && (
            <div className="bg-ui-bg-subtle flex flex-wrap items-center justify-between gap-2 px-6 py-2">
              <div className="flex items-center gap-x-2">
                <span className="bg-ui-fg-interactive size-2 rounded-full" aria-hidden />
                <Text size="small" leading="compact" weight="plus">
                  {t("eventLog.live.newEvents", { count: fresh.count })}
                </Text>
                <Text size="small" leading="compact" className="text-ui-fg-subtle">
                  {t("eventLog.live.hint")}
                </Text>
              </div>
              <Button size="small" variant="secondary" onClick={backToTop}>
                <ArrowUpMini />
                {t("eventLog.live.backToTop")}
              </Button>
            </div>
          )}

          {body}
        </DataTable>

        <LogEventDrawer
          id={openId}
          fromTable={openIndex >= 0 ? events[openIndex] : undefined}
          storage={storage}
          sourceName={sources.name}
          onClose={() => update((next) => next.delete(P.open))}
          onFilter={onFilter}
          onShowAround={onShowAround}
          onPrevious={openIndex > 0 ? openRow(openIndex - 1) : undefined}
          onNext={openIndex >= 0 && openIndex < events.length - 1 ? openRow(openIndex + 1) : undefined}
        />
        <StoragesDrawer open={storagesOpen} onOpenChange={setStoragesOpen} />
      </Container>
    </div>
  )
}

// Admin imports every plugin's entry before it renders, so the integration page finds the section by
// then. Registered here, in a module the entry imports, rather than in a file of its own that a bundler
// could drop as unused.
registerIntegrationEventLogSlot(IntegrationEventLogWidget)

export const config = defineRouteConfig({
  label: "eventLog.page.title",
  translationNs: "translation",
  icon: DocumentText,
})

const EventLogBreadcrumb = () => {
  const { t } = useTranslation()
  return <>{t("eventLog.page.title")}</>
}

export const handle = {
  breadcrumb: () => <EventLogBreadcrumb />,
}

export default EventLogPage
