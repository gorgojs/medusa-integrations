import type { RetailcrmFeedSettings } from "./settings"

export type RetailcrmFeedDTO = {
  id: string
  title: string
  file_name: string
  file_key: string | null
  is_active: boolean
  schedule: number
  settings: Partial<RetailcrmFeedSettings> | null
  last_export_at: Date | null
  last_error: string | null
  last_error_at: Date | null
  created_at: Date
  updated_at: Date
  deleted_at: Date | null
}

/** What one generation run did with one feed. */
export type RetailcrmFeedRunResult =
  | {
      id: string
      status: "generated"
      file_key: string
      previous_file_key: string | null
      products: number
      offers: number
      skipped: number
      ms: number
    }
  | { id: string; status: "failed"; error: string }
  | { id: string; status: "busy" }
