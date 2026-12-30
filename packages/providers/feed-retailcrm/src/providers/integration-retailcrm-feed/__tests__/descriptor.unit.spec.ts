jest.mock("@gorgo/telemetry", () => ({
  createTelemetryClient: () => ({ track: () => {} }),
}))

import en from "../../../admin/i18n/json/en.json"
import ru from "../../../admin/i18n/json/ru.json"
import { descriptor as feedDescriptor } from "../../../descriptor"
import { RetailcrmFeedProvider } from "../../feed-retailcrm/service"
import integrationProvider from ".."
import { RetailcrmFeedIntegrationProvider } from "../service"

const descriptor = new RetailcrmFeedIntegrationProvider().descriptor as any

/** Every translation key a descriptor refers to. */
const keysOf = (value: unknown): string[] => {
  if (typeof value === "string") {
    return value.startsWith("feedRetailcrm.") ? [value] : []
  }
  return value && typeof value === "object" ? Object.values(value).flatMap(keysOf) : []
}
const translate = (messages: any, key: string) =>
  key.split(".").reduce((node, part) => node?.[part], messages)

describe("RetailcrmFeedIntegrationProvider", () => {
  it("has the identifier of the feed provider, which links the two", () => {
    expect(integrationProvider.services).toEqual([RetailcrmFeedIntegrationProvider])
    expect(RetailcrmFeedIntegrationProvider.identifier).toBe(RetailcrmFeedProvider.identifier)
  })

  it("is an integration of the feed category with the settings of the feed", () => {
    expect(descriptor.category).toBe("feed")
    expect(Object.keys(descriptor.options)).toEqual([
      "file_name",
      "schedule",
      ...Object.keys(feedDescriptor.options),
    ])
    expect(descriptor.options.file_name).toMatchObject({ type: "string", required: true })
    expect(descriptor.options.schedule).toMatchObject({ type: "enum", default: 30 })
    expect(descriptor.options.schedule.values).toContain(1440)
  })

  it("checks values the way the feed does", () => {
    const schema = descriptor.optionsSchema
    const values = { file_name: "main", sales_channel_id: "sc_1", currency_code: "rub" }
    expect(schema.parse(values)).toMatchObject({ ...values, schedule: 30, weight_unit: "g" })
    expect(schema.safeParse({ ...values, file_name: "Main feed" }).success).toBe(false)
    expect(schema.safeParse({ ...values, currency_code: "RUB" }).success).toBe(false)
    expect(schema.safeParse({ ...values, schedule: 45 }).success).toBe(false)
  })

  it("has every text in both languages", () => {
    const keys = keysOf(feedDescriptor)
    expect(keys.length).toBeGreaterThan(10)
    for (const key of keys) {
      expect([key, typeof translate(en, key), typeof translate(ru, key)]).toEqual([
        key,
        "string",
        "string",
      ])
    }
  })
})
