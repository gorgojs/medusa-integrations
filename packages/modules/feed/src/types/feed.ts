/** The file name is part of the public link, so new ones stay URL-safe. */
export const FILE_NAME_PATTERN = /^[a-z0-9_-]+$/
export const FILE_NAME_MAX = 100

/** Generation intervals the Admin offers, in minutes. */
export const FEED_SCHEDULES = [10, 30, 60, 120, 180, 360, 720, 1440] as const
export const DEFAULT_FEED_SCHEDULE = 30

export type FeedDTO = {
  id: string
  provider_id: string
  integration_id: string | null
  title: string | null
  file_name: string | null
  file_key: string | null
  is_active: boolean
  schedule: number
  settings: Record<string, unknown> | null
  last_export_at: Date | null
  last_error: string | null
  last_error_at: Date | null
  metadata: Record<string, unknown> | null
  created_at: Date
  updated_at: Date
  deleted_at: Date | null
}

/** What one generation run did with one feed. */
export type FeedRunResult =
  | {
      id: string
      status: "generated"
      file_key: string
      previous_file_key: string | null
      products: number
      items: number
      skipped: number
      ms: number
    }
  | { id: string; status: "failed"; error: string }
  | { id: string; status: "busy" }
