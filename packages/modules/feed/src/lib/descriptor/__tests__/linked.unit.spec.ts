import type { FeedDescriptor } from "../../../types/provider"
import { FILE_NAME_PATTERN } from "../../../types/feed"
import { linkedFeedOptions, splitLinkedSettings, toIntegrationDescriptor } from "../linked"

const descriptor = {
  displayName: "test.name",
  file: { extension: "xml", mimeType: "application/xml" },
  options: {
    title: { type: "string", label: "test.title" },
    channel: {
      type: "entity",
      entity: "sales_channel",
      required: true,
      label: "test.channel",
      hint: "test.channelHint",
    },
    currency: { type: "entity", entity: "currency", label: "test.currency" },
  },
  sections: [{ id: "main", title: "test.main", options: ["title", "channel", "currency"] }],
} satisfies FeedDescriptor

describe("toIntegrationDescriptor", () => {
  const integration = toIntegrationDescriptor(descriptor)

  it("puts the file name and the schedule before the provider's own options", () => {
    expect(Object.keys(integration.options)).toEqual([
      "file_name",
      "schedule",
      "title",
      "channel",
      "currency",
    ])
    expect(integration.sections.map((section) => section.id)).toEqual(["feed-file", "main"])
    expect(integration).toMatchObject({ category: "feed", displayName: "test.name" })
  })

  it("turns an entity into text, because the Integration Module has no such field yet", () => {
    expect(integration.options.channel).toEqual({
      type: "string",
      required: true,
      label: "test.channel",
      hint: "test.channelHint",
      placeholder: "feed.placeholders.salesChannelId",
    })
    expect(integration.options.currency).toMatchObject({
      type: "string",
      pattern: "^[a-z]{3}$",
      placeholder: "feed.placeholders.currencyCode",
    })
  })
})

describe("linkedFeedOptions", () => {
  it("requires a file name of the same format as the API", () => {
    expect(linkedFeedOptions.file_name).toMatchObject({
      required: true,
      maxLength: 100,
      pattern: FILE_NAME_PATTERN.source,
    })
  })
})

describe("splitLinkedSettings", () => {
  it("separates the feed's own fields from the provider's settings", () => {
    expect(
      splitLinkedSettings({ file_name: "catalog", schedule: 60, channel: "sc_1" })
    ).toEqual({
      file_name: "catalog",
      schedule: 60,
      settings: { channel: "sc_1" },
    })
  })
})
