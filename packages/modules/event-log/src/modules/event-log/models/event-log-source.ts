import { model } from "@medusajs/framework/utils"

/**
 * What the journal was told about a source: its event catalog, the name Admin shows for it, the
 * translations of the catalog and the package it ships in.
 * Writers tell it in memory when they first write; it is kept here so Admin knows the source after
 * a restart, and when another process (a worker, `medusa exec`) did the writing.
 */
const EventLogSource = model.define("gorgo_event_log_source", {
  id: model.id({ prefix: "evsrc" }).primaryKey(),
  /** `integration:1c`, `plugin:@acme/medusa-acme`, `app:loyalty`. */
  source: model.text().unique(),
  label: model.text().nullable(),
  catalog: model.json().default({}),
  /** Language → nested keys, as in Admin's i18n. For readers outside Admin, such as Gorgo's cloud. */
  translations: model.json().default({}),
  package_name: model.text().nullable(),
  package_version: model.text().nullable(),
  /** `sourceHash` of the catalog and the translations. */
  hash: model.text().nullable(),
})

export default EventLogSource
