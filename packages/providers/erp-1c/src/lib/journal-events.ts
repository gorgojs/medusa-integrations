import { defineEvents, type EventAttributeDef } from "@gorgo/medusa-integration"
import en from "./event-log-i18n/en.json"
import ru from "./event-log-i18n/ru.json"

/**
 * Events of the CommerceML exchange in the integration's journal, under `integration:1c-catalog`.
 *
 * One exchange is one run, from `exchange.started` on `init` to `exchange.finished`, so every
 * request of it shares a `run_id`. The names and texts are those of the paid 1C provider
 * (`@gorgo-store/medusa-erp-1c`) for the steps both have, so a store moving between them reads the
 * same journal. `exchange.offers.skipped` is this package's own.
 */

const K = "onec.eventLog"
const event = (id: string) => ({ label: `${K}.events.${id}.label`, message: `${K}.events.${id}.message` })
const label = (key: string) => `${K}.attributes.${key}`

const count = (key: string, facet = false) => ({ type: "count" as const, label: label(key), facet })

const exchangeType = {
  type: "code",
  label: label("type"),
  facet: true,
  values: { catalog: `${K}.values.type.catalog`, sale: `${K}.values.type.sale` },
} as const satisfies EventAttributeDef

const fileName = {
  type: "code",
  label: label("name"),
  // Images go as one event for all of them, under this name.
  values: { images: `${K}.values.name.images` },
} as const satisfies EventAttributeDef

/**
 * The protocol step (`checkauth`, `init`, `file`, `import`, `query`, `success`) an event was
 * written at. `onecLog` sets it on every event, so every event declares it.
 */
const protocolMode = { type: "code", label: label("mode") } as const satisfies EventAttributeDef

const reason = {
  type: "code",
  label: label("reason"),
  facet: true,
  values: {
    interrupted: `${K}.values.reason.interrupted`,
    missing_credentials: `${K}.values.reason.missing_credentials`,
    invalid_credentials: `${K}.values.reason.invalid_credentials`,
    error: `${K}.values.reason.error`,
    product_not_found: `${K}.values.reason.product_not_found`,
  },
} as const satisfies EventAttributeDef

/** At most this many ids go into one event, so a big exchange stays under the event size limit. */
export const IDS_LIMIT = 200

export const onecEvents = defineEvents({
  "exchange.started": {
    ...event("started"),
    attributes: { type: exchangeType, mode: protocolMode },
  },
  "exchange.finished": {
    ...event("finished"),
    attributes: {
      type: exchangeType,
      directions: {
        type: "list",
        label: label("directions"),
        values: { import: `${K}.values.directions.import`, export: `${K}.values.directions.export` },
      },
      problems: count("problems", true),
      reason,
      error: { type: "text", label: label("error") },
      mode: protocolMode,
    },
  },
  "exchange.auth_failed": {
    ...event("authFailed"),
    level: "warn",
    attributes: { reason, mode: protocolMode },
  },
  "exchange.file.received": {
    ...event("fileReceived"),
    attributes: {
      name: fileName,
      bytes: { type: "bytes", label: label("bytes") },
      files: count("files"),
      mode: protocolMode,
    },
  },
  "exchange.file.parsed": {
    ...event("fileParsed"),
    attributes: {
      name: fileName,
      files: count("files"),
      products: count("products"),
      offers: count("offers"),
      mode: protocolMode,
    },
  },
  "exchange.catalog.imported": {
    ...event("catalogImported"),
    attributes: {
      created: count("created"),
      updated: count("updated"),
      skipped: count("skipped"),
      mode: protocolMode,
    },
  },
  "exchange.offers.imported": {
    ...event("offersImported"),
    attributes: {
      created: count("created"),
      updated: count("updated"),
      products: count("products"),
      skipped: count("skipped"),
      mode: protocolMode,
    },
  },
  "exchange.offers.skipped": {
    ...event("offersSkipped"),
    level: "warn",
    attributes: {
      offers: count("offers"),
      reason,
      external_ids: { type: "list", label: label("external_ids") },
      mode: protocolMode,
    },
  },
  "exchange.step_failed": {
    ...event("stepFailed"),
    level: "error",
    attributes: {
      error: { type: "text", label: label("error") },
      workflow: { type: "code", label: label("workflow") },
      step: { type: "code", label: label("step") },
      mode: protocolMode,
    },
  },
})

export type OnecEvents = typeof onecEvents

/**
 * Texts of the catalog in en and ru. Admin loads them into its i18n; the writer hands them to the
 * journal for readers outside Admin, such as Gorgo's cloud.
 */
export const onecTranslations = { en, ru }
