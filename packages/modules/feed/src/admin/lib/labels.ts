import { FEED_SCHEDULES } from "../../types/feed"
import type { FeedProvider } from "../types"

type Translate = {
  (key: string): string
  (key: string, params: Record<string, unknown>): string
}

export const scheduleLabel = (minutes: number, t: Translate): string =>
  (FEED_SCHEDULES as readonly number[]).includes(minutes)
    ? t(`feed.schedules.${minutes}`)
    : t("feed.schedules.other", { minutes })

/** The name of a format, with its id when the format is registered more than once. */
export const providerLabel = (
  provider: FeedProvider,
  providers: FeedProvider[],
  t: Translate
): string => {
  const name = t(provider.descriptor.displayName)
  const same = providers.filter((other) => other.identifier === provider.identifier)
  return same.length > 1 ? `${name} (${provider.instance_id})` : name
}

export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)
