import en from "../../i18n/json/en.json"
import ru from "../../i18n/json/ru.json"
import { linkedFeedOptions, linkedFeedSection, toIntegrationDescriptor } from "../../../lib/descriptor/linked"
import { FEED_SCHEDULES } from "../../../types/feed"
import { providerLabel, scheduleLabel } from "../labels"

const translate = (messages: any) => (key: string, params?: Record<string, unknown>) => {
  const text = key.split(".").reduce((node, part) => node?.[part], messages) ?? key
  return String(text).replace(/\{\{(\w+)\}\}/g, (_, name) => String(params?.[name]))
}

describe("scheduleLabel", () => {
  it("has a text for every interval the Admin offers", () => {
    for (const messages of [en, ru]) {
      for (const minutes of FEED_SCHEDULES) {
        expect(scheduleLabel(minutes, translate(messages))).not.toContain("feed.")
      }
    }
    expect(scheduleLabel(60, translate(en))).toBe("Every hour")
  })

  it("names an interval set through the API", () => {
    expect(scheduleLabel(45, translate(en))).toBe("Every 45 min")
    expect(scheduleLabel(45, translate(ru))).toBe("Каждые 45 мин")
  })
})

describe("texts the module adds to a linked integration", () => {
  const entity = toIntegrationDescriptor({
    displayName: "x",
    file: { extension: "xml", mimeType: "application/xml" },
    options: {
      channel: { type: "entity", entity: "sales_channel", label: "x" },
      currency: { type: "entity", entity: "currency", label: "x" },
    },
    sections: [],
  }).options

  it("exist in both languages", () => {
    const keys = [
      linkedFeedSection.title,
      ...Object.values(linkedFeedOptions).flatMap(({ label, hint }) => [label, hint]),
      entity.channel.placeholder,
      entity.currency.placeholder,
    ]
    for (const messages of [en, ru]) {
      for (const key of keys) {
        expect(translate(messages)(key)).not.toBe(key)
      }
    }
  })
})

describe("providerLabel", () => {
  const provider = (instance_id: string, identifier = "test") =>
    ({
      provider_id: `fd_${identifier}_${instance_id}`,
      identifier,
      instance_id,
      descriptor: { displayName: `${identifier}.name` },
    }) as any
  const t = (key: string) => key

  it("adds the id only when a format is registered more than once", () => {
    const one = [provider("default"), provider("default", "other")]
    expect(providerLabel(one[0], one, t)).toBe("test.name")
    const two = [provider("default"), provider("eu")]
    expect(providerLabel(two[1], two, t)).toBe("test.name (eu)")
  })
})
