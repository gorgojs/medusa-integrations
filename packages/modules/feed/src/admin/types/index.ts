import type { FeedDTO, FeedRunResult } from "../../types/feed"
import type { FeedDescriptor } from "../../types/provider"

type Dates = "last_export_at" | "last_error_at" | "created_at" | "updated_at" | "deleted_at"

/** A feed as `/admin/feeds` returns it. */
export type Feed = Omit<FeedDTO, Dates | "metadata" | "settings"> & {
  /** Only on the feed's own page, not in the list. */
  settings?: Record<string, unknown> | null
  last_export_at: string | null
  last_error_at: string | null
  /** Whether a registration in `medusa-config` serves the feed. */
  provider_connected: boolean
  /** Path of the public link; `null` before the first generation. */
  public_path: string | null
}

export type FeedProvider = {
  provider_id: string
  identifier: string
  instance_id: string
  integration_id: string | null
  descriptor: FeedDescriptor
  /** Why a linked provider does not work. */
  error: string | null
}

export type FeedInput = {
  provider_id?: string
  title?: string
  file_name?: string
  is_active?: boolean
  schedule?: number
  settings?: Record<string, unknown>
}

export type FeedResponse = { feed: Feed }
export type FeedsResponse = { feeds: Feed[]; count: number; limit: number; offset: number }
export type FeedProvidersResponse = { providers: FeedProvider[] }
export type FeedLaunchResponse = FeedResponse & { result: FeedRunResult }
