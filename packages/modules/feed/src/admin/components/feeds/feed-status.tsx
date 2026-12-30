import { StatusBadge } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

import type { Feed } from "../../types"

export const feedStatus = (feed: Pick<Feed, "is_active" | "provider_connected">) => {
  if (!feed.provider_connected) {
    return { color: "orange", label: "feed.details.notConnected" } as const
  }
  return feed.is_active
    ? ({ color: "green", label: "feed.general.active" } as const)
    : ({ color: "grey", label: "feed.general.inactive" } as const)
}

export const FeedStatus = ({ feed }: { feed: Feed }) => {
  const { t } = useTranslation("gorgo")
  const { color, label } = feedStatus(feed)
  return <StatusBadge color={color}>{t(label)}</StatusBadge>
}
