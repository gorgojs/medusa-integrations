import { AdminCreateFeed, AdminGetFeedsParams } from "../admin/feeds/validators"
import { AdminGetFeedParams, AdminUpdateFeed } from "../admin/feeds/[id]/validators"

const valid = { provider_id: "fd_test-feed_default", title: "Main feed", file_name: "main-feed_2" }

describe("AdminCreateFeed", () => {
  it("accepts a provider, a title and a file name and leaves the rest optional", () => {
    expect(AdminCreateFeed.parse(valid)).toEqual(valid)
  })

  it("passes the settings on: only the format can check them", () => {
    const body = { ...valid, is_active: true, schedule: 60, settings: { any: 1 } }
    expect(AdminCreateFeed.parse(body)).toEqual(body)
  })

  it.each(["", "Main", "my feed", "feed.xml", "фид", "a/b", "feed!", "x".repeat(101)])(
    "rejects the file name %p",
    (file_name) => {
      expect(AdminCreateFeed.safeParse({ ...valid, file_name }).success).toBe(false)
    }
  )

  it.each(["", "   ", "x".repeat(256)])("rejects the title %p", (title) => {
    expect(AdminCreateFeed.safeParse({ ...valid, title }).success).toBe(false)
  })

  it.each([0, -5, 1.5, 525601])("rejects the schedule %p", (schedule) => {
    expect(AdminCreateFeed.safeParse({ ...valid, schedule }).success).toBe(false)
  })

  it.each(["provider_id", "title", "file_name"])("requires %s", (key) => {
    expect(AdminCreateFeed.safeParse({ ...valid, [key]: undefined }).success).toBe(false)
  })
})

describe("AdminUpdateFeed", () => {
  it("accepts any single field", () => {
    expect(AdminUpdateFeed.parse({ schedule: 10 })).toEqual({ schedule: 10 })
  })

  it("does not move a feed to another format", () => {
    expect(AdminUpdateFeed.safeParse({ provider_id: "fd_other_default" }).success).toBe(false)
  })
})

describe("query validators", () => {
  it("lists 20 feeds from the start by default", () => {
    expect(AdminGetFeedsParams.parse({})).toMatchObject({ limit: 20, offset: 0 })
  })

  it("filters by provider, integration and mode", () => {
    expect(
      AdminGetFeedsParams.parse({ provider_id: "fd_a_b", integration_id: "int_a_b", linked: "false" })
    ).toMatchObject({ provider_id: "fd_a_b", integration_id: "int_a_b", linked: false })
    expect(AdminGetFeedsParams.safeParse({ linked: "maybe" }).success).toBe(false)
  })

  it("takes an optional fields list for one feed", () => {
    expect(AdminGetFeedParams.parse({ fields: "id,title" })).toEqual({ fields: "id,title" })
  })
})
