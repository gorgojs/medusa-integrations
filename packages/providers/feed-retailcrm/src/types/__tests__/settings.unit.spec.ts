import {
  RetailcrmFeedSettingsSchema,
  isGenerationReady,
} from "../settings"

describe("RetailcrmFeedSettingsSchema", () => {
  it("fills in the weight and dimension units", () => {
    expect(RetailcrmFeedSettingsSchema.parse({})).toEqual({
      weight_unit: "g",
      dimension_unit: "cm",
    })
  })

  it("accepts a full set of settings", () => {
    const settings = {
      shop_name: "Shop",
      company: "Company",
      sales_channel_id: "sc_1",
      currency_code: "rub",
      product_url_template: "https://shop.example/products/{handle}",
      weight_unit: "kg",
      dimension_unit: "mm",
    }

    expect(RetailcrmFeedSettingsSchema.parse(settings)).toEqual(settings)
  })

  it("rejects a shop name or company longer than 255 characters", () => {
    expect(RetailcrmFeedSettingsSchema.safeParse({ shop_name: "a".repeat(256) }).success).toBe(false)
    expect(RetailcrmFeedSettingsSchema.safeParse({ company: "a".repeat(256) }).success).toBe(false)
    expect(RetailcrmFeedSettingsSchema.safeParse({ shop_name: "a".repeat(255) }).success).toBe(true)
  })

  it.each(["RUB", "ru", "rubl", "r1b", ""])("rejects currency code %p", (currency_code) => {
    expect(RetailcrmFeedSettingsSchema.safeParse({ currency_code }).success).toBe(false)
  })

  it("rejects a product url template that is not an http(s) url", () => {
    const result = RetailcrmFeedSettingsSchema.safeParse({
      product_url_template: "ftp://shop.example/{handle}",
    })

    expect(result.success).toBe(false)
  })

  it("rejects a product url template without {handle}", () => {
    const result = RetailcrmFeedSettingsSchema.safeParse({
      product_url_template: "https://shop.example/products",
    })

    expect(result.success).toBe(false)
  })

  it("accepts http and https templates", () => {
    for (const product_url_template of [
      "http://shop.example/{handle}",
      "https://shop.example/p/{handle}?ref=feed",
    ]) {
      expect(RetailcrmFeedSettingsSchema.safeParse({ product_url_template }).success).toBe(true)
    }
  })

  it("rejects unknown units", () => {
    expect(RetailcrmFeedSettingsSchema.safeParse({ weight_unit: "lb" }).success).toBe(false)
    expect(RetailcrmFeedSettingsSchema.safeParse({ dimension_unit: "in" }).success).toBe(false)
  })
})

describe("isGenerationReady", () => {
  it("is true when a sales channel and a currency are set", () => {
    expect(isGenerationReady({ sales_channel_id: "sc_1", currency_code: "rub" })).toBe(true)
  })

  it("is false when either one is missing", () => {
    expect(isGenerationReady({ sales_channel_id: "sc_1" })).toBe(false)
    expect(isGenerationReady({ currency_code: "rub" })).toBe(false)
  })

  it("is false without settings", () => {
    expect(isGenerationReady({})).toBe(false)
    expect(isGenerationReady(null)).toBe(false)
    expect(isGenerationReady(undefined)).toBe(false)
  })
})
