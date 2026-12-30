import { useQuery } from "@tanstack/react-query"

import { sdk } from "../lib/sdk"

export type EntityChoice = { value: string; label: string }

/** Choices for the settings that point at a record of the store. */
export const useStoreEntities = () => {
  const { data: channels } = useQuery({
    queryKey: ["gorgo-feed-sales-channels"],
    queryFn: () => sdk.admin.salesChannel.list({ limit: 1000, fields: "id,name" }),
  })
  const { data: stores } = useQuery({
    queryKey: ["gorgo-feed-store"],
    queryFn: () => sdk.admin.store.list(),
  })

  const choices: Record<"sales_channel" | "currency", EntityChoice[]> = {
    sales_channel: (channels?.sales_channels ?? []).map(({ id, name }) => ({
      value: id,
      label: name,
    })),
    currency: (stores?.stores?.[0]?.supported_currencies ?? []).map(({ currency_code }) => ({
      value: currency_code,
      label: currency_code.toUpperCase(),
    })),
  }
  return choices
}
