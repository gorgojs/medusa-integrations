import type { FeedOptionDef } from "../../../types/option"
import { parseFeedSettings, validateFeedSettingsDraft } from "../schema"

const options = {
  name: { type: "string", label: "name", maxLength: 5 },
  template: { type: "string", label: "template", pattern: "^https?://.*\\{handle\\}" },
  site: { type: "url", label: "site", protocols: ["https"] },
  limit: { type: "number", label: "limit", int: true, min: 1, max: 10 },
  draft: { type: "boolean", label: "draft", default: false },
  unit: { type: "enum", label: "unit", values: ["g", "kg"], default: "g" },
  every: { type: "enum", label: "every", values: [10, 30] },
  channel: { type: "entity", label: "channel", entity: "sales_channel", required: true },
  currency: { type: "entity", label: "currency", entity: "currency" },
} satisfies Record<string, FeedOptionDef>

describe("parseFeedSettings", () => {
  it("fills the defaults and keeps the given values", () => {
    expect(parseFeedSettings(options, { channel: "sc_1", unit: "kg", every: 30 })).toEqual({
      channel: "sc_1",
      unit: "kg",
      every: 30,
      draft: false,
    })
  })

  it("names the required settings that are missing", () => {
    expect(() => parseFeedSettings(options, null)).toThrow("Settings incomplete: channel")
  })

  it.each(["", null, undefined])("takes %p as not filled in", (value) => {
    expect(() => parseFeedSettings(options, { channel: value })).toThrow(
      "Settings incomplete: channel"
    )
    expect(parseFeedSettings(options, { channel: "sc_1", unit: value })).toMatchObject({
      unit: "g",
    })
  })

  it.each([
    ["name", "longer"],
    ["template", "https://shop.example/products"],
    ["site", "http://shop.example"],
    ["limit", 0],
    ["limit", 1.5],
    ["limit", "3"],
    ["draft", "yes"],
    ["unit", "lb"],
    ["every", 15],
    ["currency", "RUB"],
  ])("rejects %s: %p", (key, value) => {
    expect(() => parseFeedSettings(options, { channel: "sc_1", [key]: value })).toThrow(
      new RegExp(`^Settings invalid: ${key}: `)
    )
  })

  it("leaves out keys the descriptor does not have", () => {
    expect(parseFeedSettings(options, { channel: "sc_1", old_key: 1 })).not.toHaveProperty(
      "old_key"
    )
  })
})

describe("validateFeedSettingsDraft", () => {
  it("accepts settings without the required ones and adds no defaults", () => {
    expect(validateFeedSettingsDraft(options, { name: "Shop" })).toEqual({ name: "Shop" })
  })

  it("drops empty values", () => {
    expect(validateFeedSettingsDraft(options, { name: "", unit: null })).toEqual({})
  })

  it("rejects a wrong value", () => {
    expect(() => validateFeedSettingsDraft(options, { unit: "lb" })).toThrow(
      /^Settings invalid: unit: /
    )
  })

  it("rejects a key the descriptor does not have", () => {
    expect(() => validateFeedSettingsDraft(options, { shop: "Shop" })).toThrow(
      "Settings invalid: shop: unknown setting"
    )
  })
})
