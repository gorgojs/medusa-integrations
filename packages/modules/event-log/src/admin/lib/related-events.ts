import { useInfiniteQuery } from "@tanstack/react-query"
import { sdk } from "./sdk"
import { EVENT_LOG_QUERY_KEY } from "./event-log"
import type { AdminLogListResponse } from "../../types/http"

/**
 * The history of an entity, `order:<id>`: its own events and those of everything tied to it, written
 * by any source. The backend finds what is tied to it. The newest events `pageSize` at a time, a
 * "Show more" reads the next page by the cursor. No stream here: the list is read again every 10
 * seconds while the page is open.
 */
export function useRelatedEvents(related: string, pageSize: number) {
  return useInfiniteQuery({
    queryKey: [EVENT_LOG_QUERY_KEY, "related-events", related],
    queryFn: ({ pageParam }) =>
      sdk.client.fetch<AdminLogListResponse>("/admin/event-log", {
        query: { related, limit: pageSize, ...(pageParam ? { cursor: pageParam } : {}) },
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.state === "ok" ? (last.next ?? undefined) : undefined),
    staleTime: 5_000,
    refetchInterval: 10_000,
    retry: false,
  })
}
