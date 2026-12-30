import type { Feed } from "../types"
import { missingOptions } from "./settings-form"

type NoticeFeed = Pick<Feed, "provider_connected" | "integration_id" | "is_active" | "settings">

export type FeedNotice =
  | { type: "not_connected" }
  | { type: "linked"; integration_id: string }
  | { type: "missing"; options: string[] }
  | { type: "inactive" }

/** The one thing to tell the merchant about a feed: the first reason it needs attention. */
export const feedNotice = (
  { provider_connected, integration_id, is_active, settings }: NoticeFeed,
  options: Parameters<typeof missingOptions>[0]
): FeedNotice | null => {
  if (!provider_connected) {
    return { type: "not_connected" }
  }
  if (integration_id) {
    return { type: "linked", integration_id }
  }
  const missing = missingOptions(options, settings)
  if (missing.length) {
    return { type: "missing", options: missing }
  }
  return is_active ? null : { type: "inactive" }
}
