import type { RetailcrmFeedRunResult } from "../../types/feed"
import type { RetailcrmFeedSettings } from "../../types/settings"

export type RetailcrmFeed = {
  id: string
  title: string
  file_name: string
  /** Set once a file has been generated. */
  file_key: string | null
  is_active: boolean
  /** Minutes between generations. */
  schedule: number
  settings?: Partial<RetailcrmFeedSettings> | null
  last_export_at: string | null
  last_error: string | null
  last_error_at: string | null
  created_at: string
  updated_at: string
}

export type RetailcrmFeedInput = {
  title?: string
  file_name?: string
  is_active?: boolean
  schedule?: number
  settings?: Partial<RetailcrmFeedSettings>
}

export type RetailcrmFeedResponse = {
  retailcrm_feed: RetailcrmFeed
}

export type RetailcrmFeedsResponse = {
  retailcrm_feeds: RetailcrmFeed[]
  count: number
  limit: number
  offset: number
}

export type RetailcrmFeedLaunchResponse = RetailcrmFeedResponse & {
  result: RetailcrmFeedRunResult
}
