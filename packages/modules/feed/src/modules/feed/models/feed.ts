import { model } from "@medusajs/framework/utils"

const Feed = model
  .define("feed", {
    id: model.id().primaryKey(),
    /** `fd_<identifier>_<id>`, the registration the feed belongs to. */
    provider_id: model.text(),
    /** `int_<identifier>_<id>` when the feed's settings live in the Integration Module. */
    integration_id: model.text().nullable(),
    title: model.text().nullable(),
    file_name: model.text().nullable(),
    /** Key of the generated file in the File Module. */
    file_key: model.text().nullable(),
    is_active: model.boolean().default(false),
    /** Minutes between generations. */
    schedule: model.number().default(30),
    /** Provider settings; empty when they live in the Integration Module. */
    settings: model.json().nullable(),
    last_export_at: model.dateTime().nullable(),
    last_error: model.text().nullable(),
    last_error_at: model.dateTime().nullable(),
    /** For the store's own code; the module never reads it. */
    metadata: model.json().nullable(),
  })
  .indexes([
    {
      name: "IDX_feed_integration_id_unique",
      on: ["integration_id"],
      unique: true,
      where: "integration_id IS NOT NULL AND deleted_at IS NULL",
    },
  ])

export default Feed
