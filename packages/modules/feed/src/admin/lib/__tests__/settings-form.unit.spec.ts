import type { FeedOptionDef } from "../../../types/option"
import {
  missingOptions,
  toFormValues,
  toSettings,
  visibleOptions,
} from "../settings-form"

const options = {
  name: { type: "string", label: "name" },
  channel: { type: "entity", entity: "sales_channel", required: true, label: "channel" },
  unit: { type: "enum", values: ["g", "kg"], default: "g", label: "unit" },
  rate: { type: "enum", values: [10, 20], label: "rate" },
  limit: { type: "number", label: "limit" },
  gift: { type: "boolean", label: "gift" },
  gift_text: {
    type: "string",
    label: "gift_text",
    visibleWhen: { field: "gift", equals: true },
  },
} satisfies Record<string, FeedOptionDef>

describe("toFormValues", () => {
  it("fills the form with the stored values, the defaults and empty fields", () => {
    expect(toFormValues(options, { name: null, channel: "sc_1", rate: 20, limit: 5 })).toEqual({
      name: "",
      channel: "sc_1",
      unit: "g",
      rate: "20",
      limit: "5",
      gift: false,
      gift_text: "",
    })
    expect(toFormValues(options, null).unit).toBe("g")
  })
})

describe("toSettings", () => {
  it("turns the form back into values of the right types and drops empty ones", () => {
    const form = {
      name: "  Shop ",
      channel: "sc_1",
      unit: "kg",
      rate: "20",
      limit: "5.5",
      gift: true,
      gift_text: " ",
    }
    expect(toSettings(options, form)).toEqual({
      name: "Shop",
      channel: "sc_1",
      unit: "kg",
      rate: 20,
      limit: 5.5,
      gift: true,
    })
  })

  it("returns what it was given", () => {
    const stored = { name: "Shop", channel: "sc_1", unit: "g", rate: 10, limit: 0, gift: false }
    expect(toSettings(options, toFormValues(options, stored))).toEqual(stored)
  })

  it("leaves a value that is not a number to the API, which names the field", () => {
    expect(toSettings(options, { ...toFormValues(options, {}), limit: "ten" })).toMatchObject({
      limit: "ten",
    })
  })
})

describe("visibleOptions", () => {
  const ids = ["name", "gift", "gift_text"]

  it("hides an option until the one it depends on has the value", () => {
    expect(visibleOptions(options, ids, toFormValues(options, {}))).toEqual(["name", "gift"])
    expect(visibleOptions(options, ids, toFormValues(options, { gift: true }))).toEqual(ids)
  })

  it("compares a number of the condition with the text of the field", () => {
    const byRate = {
      ...options,
      gift_text: { ...options.gift_text, visibleWhen: { field: "rate", equals: 20 } },
    }
    expect(visibleOptions(byRate, ids, toFormValues(options, { rate: 20 }))).toEqual(ids)
    expect(visibleOptions(byRate, ids, toFormValues(options, { rate: 10 }))).toEqual(["name", "gift"])
  })

  it("skips an id the format does not describe", () => {
    expect(visibleOptions(options, ["gone", "name"], toFormValues(options, {}))).toEqual(["name"])
  })
})

describe("missingOptions", () => {
  it("lists the required settings without a value", () => {
    expect(missingOptions(options, {})).toEqual(["channel"])
    expect(missingOptions(options, { channel: "" })).toEqual(["channel"])
    expect(missingOptions(options, { channel: "sc_1" })).toEqual([])
  })
})
