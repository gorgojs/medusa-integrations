import { toast } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"

import { errorMessage } from "../lib/labels"
import { sdk } from "../lib/sdk"
import type {
  Feed,
  FeedInput,
  FeedProvider,
  FeedProvidersResponse,
  FeedResponse,
  FeedsResponse,
} from "../types"

const feedsKey = ["gorgo-feeds"]
const feedKey = (id: string) => ["gorgo-feed", id]

/** Feeds of this page: the ones set up in Integrations are shown there. */
export const useFeeds = (limit: number, offset: number) =>
  useQuery({
    queryKey: [...feedsKey, limit, offset],
    queryFn: () =>
      sdk.client.fetch<FeedsResponse>("/admin/feeds", {
        query: { linked: false, limit, offset },
      }),
    throwOnError: true,
  })

export const useFeed = (id: string): Feed | undefined =>
  useQuery({
    queryKey: feedKey(id),
    queryFn: () => sdk.client.fetch<FeedResponse>(`/admin/feeds/${id}`),
    throwOnError: true,
  }).data?.feed

export const useFeedProviders = (): FeedProvider[] | undefined =>
  useQuery({
    queryKey: ["gorgo-feed-providers"],
    queryFn: () => sdk.client.fetch<FeedProvidersResponse>("/admin/feeds/providers"),
    throwOnError: true,
  }).data?.providers

/** A change of a feed: refreshes what the pages show and reports an error. */
export const useFeedMutation = <Variables = void, Data = unknown>(
  mutationFn: (variables: Variables) => Promise<Data>,
  onSuccess: (data: Data) => void
) => {
  const { t } = useTranslation("gorgo")
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: feedsKey })
      queryClient.invalidateQueries({ queryKey: ["gorgo-feed"] })
      onSuccess(data)
    },
    onError: (error) => {
      toast.error(t("feed.general.error"), { description: errorMessage(error) })
    },
  })
}

export const saveFeed = (id: string, body: FeedInput) =>
  sdk.client.fetch<FeedResponse>(`/admin/feeds/${id}`, { method: "POST", body })
