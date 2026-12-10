jest.mock(
  "@gorgo/telemetry",
  () => ({ createTelemetryClient: () => ({ track: () => {} }) }),
  { virtual: true }
)

import { readFileSync } from "fs"
import { join } from "path"
import { RETAILCRM_FEED_MODULE } from ".."
import RetailcrmFeed from "../models/retailcrm-feed"

type SnapshotColumn = { name: string; nullable: boolean; default?: string }

const snapshot = JSON.parse(
  readFileSync(
    join(__dirname, "../migrations/.snapshot-medusa-retailcrm-feed.json"),
    "utf-8"
  )
)
const table = snapshot.tables.find(
  (t: { name: string }) => t.name === "retailcrm_feed"
)
const columns: Record<string, SnapshotColumn> = table.columns

const fields = Object.entries(RetailcrmFeed.parse().schema).map(
  ([name, property]) =>
    (property as { parse: (name: string) => any }).parse(name)
)
const byName = Object.fromEntries(fields.map((field) => [field.fieldName, field]))

describe("retailcrm feed module", () => {
  it("registers under the retailcrmFeed key", () => {
    expect(RETAILCRM_FEED_MODULE).toBe("retailcrmFeed")
  })

  it("creates feeds inactive, exported every 30 minutes and without settings", () => {
    expect(byName.is_active.defaultValue).toBe(false)
    expect(byName.schedule.defaultValue).toBe(30)
    expect(byName.settings.nullable).toBe(true)
  })

  it("requires a title and a file name", () => {
    expect(byName.title.nullable).toBe(false)
    expect(byName.file_name.nullable).toBe(false)
  })

  it("starts without a stored file, an export time or an error", () => {
    for (const name of ["file_key", "last_export_at", "last_error", "last_error_at"]) {
      expect(byName[name].nullable).toBe(true)
    }
  })

  it("prefixes ids with rcfeed", () => {
    expect(byName.id.dataType.options.prefix).toBe("rcfeed")
  })

  it("has a migration column for every model field and no other", () => {
    expect(Object.keys(columns).sort()).toEqual(
      fields.map((field) => field.fieldName).sort()
    )
  })

  it.each(fields.map((field) => [field.fieldName, field]))(
    "keeps %s in step with the migration snapshot",
    (name, field) => {
      const column = columns[name]

      expect(column.nullable).toBe(field.nullable)
      if (field.defaultValue !== undefined) {
        expect(column.default).toBe(String(field.defaultValue))
      }
    }
  )
})
