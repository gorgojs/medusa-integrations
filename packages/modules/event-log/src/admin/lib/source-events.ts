import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { sdk } from "./sdk"
import { EVENT_LOG_QUERY_KEY } from "./event-log"
import type { AdminLogHistogramResponse, AdminLogListResponse } from "../../types/http"
import type { LogEvent, LogNotice } from "../../types"
import { useLogStorages } from "./event-log"
import { PERIODS } from "./period"

/**
 * The journal of one source and one of its instances, as the section on an integration's page reads
 * it: the latest events a page at a time, the counts of the last 24 hours, and new events as they are
 * written. `instance` is `""` for the default instance, whose events are written without one.
 */
export type SourceScope = { source: string; instance: string }

const sourceKey = (scope: SourceScope) => [EVENT_LOG_QUERY_KEY, "source-events", scope.source, scope.instance]

/**
 * The latest events, `pageSize` at a time: "Show 5 more" reads the next page by the cursor. While
 * `live` the stream brings new events and nothing polls.
 */
export function useSourceEvents(scope: SourceScope, pageSize: number, live: boolean) {
  return useInfiniteQuery({
    queryKey: sourceKey(scope),
    queryFn: ({ pageParam }) =>
      sdk.client.fetch<AdminLogListResponse>("/admin/event-log", {
        query: {
          source: [scope.source],
          instance: scope.instance,
          limit: pageSize,
          ...(pageParam ? { cursor: pageParam } : {}),
        },
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.state === "ok" ? (last.next ?? undefined) : undefined),
    staleTime: 5_000,
    // Admin's query client turns off refetching on focus; without the stream the section polls.
    refetchInterval: live ? false : 10_000,
    refetchOnWindowFocus: !live,
    retry: false,
  })
}

const RECONNECT_MAX_MS = 30_000

/**
 * New events of the source from `GET /admin/event-log/stream`, put at the top of the first page the
 * moment the backend writes them. Returns whether the stream is connected and the ids of the events
 * it brought, for the section to mark them for a moment.
 */
export function useSourceStream(scope: SourceScope): { live: boolean; fresh: string[] } {
  const client = useQueryClient()
  const [live, setLive] = useState(false)
  const [fresh, setFresh] = useState<string[]>([])
  const { source, instance } = scope

  useEffect(() => {
    const key = sourceKey({ source, instance })
    let stopped = false
    let abort: (() => void) | undefined
    let connectedBefore = false
    const timers: ReturnType<typeof setTimeout>[] = []

    const add = (event: LogEvent) => {
      client.setQueryData<InfiniteData<AdminLogListResponse, string | undefined>>(key, (data) => {
        const first = data?.pages[0]
        if (!data || !first || first.state !== "ok" || data.pages.some((p) => p.events.some((e) => e.id === event.id))) return data
        const events = [event, ...first.events].sort((a, b) => (a.id < b.id ? 1 : -1))
        const count = first.count === null ? null : first.count + 1
        return { ...data, pages: [{ ...first, events, count }, ...data.pages.slice(1)] }
      })
      setFresh((ids) => [...ids, event.id])
      timers.push(setTimeout(() => setFresh((ids) => ids.filter((id) => id !== event.id)), 4_000))
    }

    const run = async () => {
      let attempt = 0
      while (!stopped) {
        try {
          const response = await sdk.client.fetchStream("/admin/event-log/stream", { query: { source, instance } })
          abort = response.abort
          for await (const message of response.stream) {
            if (stopped) break
            if (message.event === "ready") {
              attempt = 0
              setLive(true)
              // Events written while the stream was down are read again.
              if (connectedBefore) client.invalidateQueries({ queryKey: key })
              connectedBefore = true
            } else if (message.event === "log" && message.data) {
              add(JSON.parse(message.data) as LogEvent)
            }
          }
        } catch (error) {
          // No storage to stream from, or a version without the stream: stop for good.
          if ((error as Error)?.message?.includes("status 404")) stopped = true
        }
        setLive(false)
        if (stopped) break
        await new Promise((resolve) => setTimeout(resolve, Math.min(RECONNECT_MAX_MS, 1000 * 2 ** attempt++)))
      }
    }
    run()
    return () => {
      stopped = true
      abort?.()
      timers.forEach(clearTimeout)
      setLive(false)
    }
  }, [source, instance, client])

  return { live, fresh }
}

export const COUNTED_LEVELS = ["info", "warn", "error"] as const
export type LevelCounts = Record<(typeof COUNTED_LEVELS)[number], number>

/** The periods the counts are taken over, shortest first. */
export const COUNT_PERIODS = ["24h", "7d", "30d"] as const
export type CountPeriod = (typeof COUNT_PERIODS)[number]

/**
 * The shortest period that holds the newest event: the last 24 hours while the source writes every
 * day, a week or a month when it writes rarely. `undefined` when the newest event is older than 30
 * days: then there is nothing to count.
 */
export function countPeriod(latestTime: string | undefined, now = Date.now()): CountPeriod | undefined {
  if (!latestTime) return undefined
  const age = now - new Date(latestTime).getTime()
  return COUNT_PERIODS.find((period) => age <= PERIODS[period])
}

/**
 * How many events of each level the source wrote over `period`, summed from the histogram.
 * `undefined` while loading, or when the storage cannot count. `latest`, the id of the newest event,
 * reads them again when a new event comes.
 */
export function useSourceCounts(
  scope: SourceScope,
  period: CountPeriod | undefined,
  latest: string | undefined
): LevelCounts | undefined {
  const { data } = useQuery({
    queryKey: [EVENT_LOG_QUERY_KEY, "source-counts", scope.source, scope.instance, period, latest],
    queryFn: () =>
      sdk.client.fetch<AdminLogHistogramResponse>("/admin/event-log/histogram", {
        query: {
          source: [scope.source],
          instance: scope.instance,
          start: new Date(Date.now() - PERIODS[period!]).toISOString(),
        },
      }),
    enabled: !!period,
    staleTime: 30_000,
    placeholderData: (previous) => previous,
    retry: false,
  })
  return useMemo(() => {
    if (!period || data?.state !== "ok") return undefined
    const counts: LevelCounts = { info: 0, warn: 0, error: 0 }
    for (const bucket of data.buckets) {
      for (const level of COUNTED_LEVELS) counts[level] += bucket.counts[level] ?? 0
    }
    return counts
  }, [data])
}

/**
 * What the storages say that concerns the source: refusals of the whole journal (not paid, key not
 * accepted) and refusals of this source (its plugin's subscription ended).
 */
export function useSourceNotices(source: string): LogNotice[] {
  const { data } = useLogStorages()
  return useMemo(
    () =>
      (data?.storages ?? [])
        .flatMap((storage) => storage.notices ?? [])
        .filter((notice) => (notice.sources ? notice.sources.includes(source) : notice.level === "error")),
    [data, source]
  )
}
