import { model } from "@medusajs/framework/utils"

import type { RetailcrmFeedSettings } from "../../../types/settings"

const RetailcrmFeed = model.define("retailcrm_feed", {
  id: model.id({ prefix: "rcfeed" }).primaryKey(),
  title: model.text(),
  file_name: model.text(),
  file_key: model.text().nullable(),
  is_active: model.boolean().default(false),
  schedule: model.number().default(30),
  settings: model.json<RetailcrmFeedSettings>().nullable(),
  last_export_at: model.dateTime().nullable(),
  last_error: model.text().nullable(),
  last_error_at: model.dateTime().nullable(),
})

export default RetailcrmFeed
