import type { FeedOptionDef } from "../../../types/option"
import { feedNotice } from "../feed-notice"

const options = {
  channel: { type: "entity", entity: "sales_channel", required: true, label: "channel" },
} satisfies Record<string, FeedOptionDef>
const feed = {
  provider_connected: true,
  integration_id: null,
  is_active: true,
  settings: { channel: "sc_1" },
}

describe("feedNotice", () => {
  it("says nothing about a feed that is generated on schedule", () => {
    expect(feedNotice(feed, options)).toBeNull()
  })

  it("says that an inactive feed is not generated on schedule", () => {
    expect(feedNotice({ ...feed, is_active: false }, options)).toEqual({ type: "inactive" })
  })

  it("asks for the required settings first", () => {
    expect(feedNotice({ ...feed, is_active: false, settings: null }, options)).toEqual({
      type: "missing",
      options: ["channel"],
    })
  })

  it("sends to the integration of a linked feed, whatever its state", () => {
    expect(
      feedNotice({ ...feed, integration_id: "int_x_1", is_active: false, settings: null }, options)
    ).toEqual({ type: "linked", integration_id: "int_x_1" })
  })

  it("tells first that the provider is not connected", () => {
    expect(
      feedNotice({ ...feed, provider_connected: false, integration_id: "int_x_1" }, options)
    ).toEqual({ type: "not_connected" })
  })
})
