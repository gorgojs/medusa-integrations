import { useQuery } from "@tanstack/react-query"

import { sdk } from "../lib/sdk"
import type { RetailcrmFeedResponse } from "../types"

export const retailcrmFeedKey = (id: string | undefined) => ["retailcrm-feed", id]
export const retailcrmFeedsKey = ["retailcrm-feeds"]

/** The feed of the open detail page. A failed load goes to the error boundary. */
export const useRetailcrmFeed = (id: string | undefined) => {
  const { data, isError, error } = useQuery<RetailcrmFeedResponse>({
    queryKey: retailcrmFeedKey(id),
    queryFn: () =>
      sdk.client.fetch<RetailcrmFeedResponse>(`/admin/retailcrm-feeds/${id}`),
    enabled: Boolean(id),
  })

  if (isError) {
    throw error
  }

  return data?.retailcrm_feed
}
