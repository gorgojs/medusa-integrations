import {
  AdminCreateRetailcrmFeed,
  AdminGetRetailcrmFeedsParams,
  RETAILCRM_FEED_FILE_NAME_PATTERN,
} from "../admin/retailcrm-feeds/validators"
import {
  AdminGetRetailcrmFeedParams,
  AdminUpdateRetailcrmFeed,
} from "../admin/retailcrm-feeds/[id]/validators"

const valid = { title: "Main feed", file_name: "main-feed_2" }

describe("AdminCreateRetailcrmFeed", () => {
  it("accepts a title and a file name and leaves the rest optional", () => {
    expect(AdminCreateRetailcrmFeed.parse(valid)).toEqual(valid)
  })

  it("accepts every field, applying the unit defaults of the settings", () => {
    const parsed = AdminCreateRetailcrmFeed.parse({
      ...valid,
      is_active: true,
      schedule: 60,
      settings: {
        shop_name: "Gorgo Store",
        company: "Gorgo LLC",
        sales_channel_id: "sc_main",
        currency_code: "rub",
        product_url_template: "https://shop.example.com/products/{handle}",
      },
    })

    expect(parsed).toMatchObject({
      is_active: true,
      schedule: 60,
      settings: { weight_unit: "g", dimension_unit: "cm", currency_code: "rub" },
    })
  })

  it.each(["", "Main", "my feed", "feed.xml", "фид", "a/b", "feed!"])(
    "rejects the file name %p",
    (file_name) => {
      expect(AdminCreateRetailcrmFeed.safeParse({ ...valid, file_name }).success).toBe(false)
    }
  )

  it.each(["a", "feed", "feed-1", "feed_1", "0123"])(
    "accepts the file name %p",
    (file_name) => {
      expect(RETAILCRM_FEED_FILE_NAME_PATTERN.test(file_name)).toBe(true)
      expect(AdminCreateRetailcrmFeed.safeParse({ ...valid, file_name }).success).toBe(true)
    }
  )

  it("rejects a blank title and a title that is too long", () => {
    expect(AdminCreateRetailcrmFeed.safeParse({ ...valid, title: "   " }).success).toBe(false)
    expect(AdminCreateRetailcrmFeed.safeParse({ ...valid, title: "x".repeat(256) }).success).toBe(false)
  })

  it("requires a title and a file name", () => {
    expect(AdminCreateRetailcrmFeed.safeParse({ file_name: "main" }).success).toBe(false)
    expect(AdminCreateRetailcrmFeed.safeParse({ title: "Main" }).success).toBe(false)
  })

  it.each([0, -5, 1.5])("rejects the schedule %p", (schedule) => {
    expect(AdminCreateRetailcrmFeed.safeParse({ ...valid, schedule }).success).toBe(false)
  })

  it("rejects settings the settings schema rejects", () => {
    const parse = (settings: unknown) =>
      AdminCreateRetailcrmFeed.safeParse({ ...valid, settings }).success

    expect(parse({ currency_code: "RUB" })).toBe(false)
    expect(parse({ product_url_template: "https://shop.example.com/products" })).toBe(false)
    expect(parse({ product_url_template: "ftp://shop.example.com/{handle}" })).toBe(false)
    expect(parse({ weight_unit: "lb" })).toBe(false)
    expect(parse({ dimension_unit: "in" })).toBe(false)
  })

  it("drops keys it does not know, such as a platform", () => {
    const parsed = AdminCreateRetailcrmFeed.parse({
      ...valid,
      settings: { platform: "Medusa", shop_name: "Gorgo" },
      extra: 1,
    })

    expect(parsed).not.toHaveProperty("extra")
    expect(parsed.settings).not.toHaveProperty("platform")
  })
})

describe("AdminUpdateRetailcrmFeed", () => {
  it("accepts an empty body and any single field", () => {
    expect(AdminUpdateRetailcrmFeed.parse({})).toEqual({})
    expect(AdminUpdateRetailcrmFeed.parse({ is_active: false })).toEqual({ is_active: false })
    expect(AdminUpdateRetailcrmFeed.parse({ schedule: 10 })).toEqual({ schedule: 10 })
  })

  it("keeps the rules of the create body", () => {
    expect(AdminUpdateRetailcrmFeed.safeParse({ file_name: "Bad Name" }).success).toBe(false)
    expect(AdminUpdateRetailcrmFeed.safeParse({ title: "" }).success).toBe(false)
    expect(AdminUpdateRetailcrmFeed.safeParse({ settings: { currency_code: "rubles" } }).success).toBe(false)
  })
})

describe("query validators", () => {
  it("lists 20 feeds from the start by default", () => {
    expect(AdminGetRetailcrmFeedsParams.parse({})).toMatchObject({ limit: 20, offset: 0 })
  })

  it("takes the paging from the query string", () => {
    expect(AdminGetRetailcrmFeedsParams.parse({ limit: "5", offset: "10" })).toMatchObject({
      limit: 5,
      offset: 10,
    })
  })

  it("takes an optional fields list for one feed", () => {
    expect(AdminGetRetailcrmFeedParams.parse({})).toEqual({})
    expect(AdminGetRetailcrmFeedParams.parse({ fields: "id,title" })).toEqual({ fields: "id,title" })
  })
})
