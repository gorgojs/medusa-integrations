import { asValue, createContainer } from "@medusajs/framework/awilix"

import { AbstractFeedProvider } from "../../../types/provider"
import loadProviders from "../loaders/load-providers"
import FeedModuleService from "../service"
import { feedProviderKey, FEED_REGISTRATIONS_KEY, type FeedRegistration } from "../utils"

class TestProvider extends AbstractFeedProvider {
  static identifier = "test-feed"
  get descriptor(): any {
    return { displayName: "test", options: {}, sections: [], file: {} }
  }
  getSelection() {
    return {}
  }
  buildItems() {
    return []
  }
  createWriter(): any {
    return {}
  }
  optionsForTest() {
    return this.options_
  }
}
class OtherProvider extends TestProvider {
  static identifier = "other-feed"
}

const load = async (
  providers: { service?: any; id?: string; options?: Record<string, unknown> }[]
) => {
  const container = createContainer()
  container.register({ logger: asValue({ warn: jest.fn() }) })
  await loadProviders({
    container,
    options: {
      providers: providers.map(({ service = TestProvider, ...rest }) => ({
        resolve: { services: [service] },
        ...rest,
      })),
    },
  } as any)
  return container.resolve<Map<string, FeedRegistration>>(FEED_REGISTRATIONS_KEY)
}

describe("feedProviderKey", () => {
  it("is `default` without an id", () => {
    expect(feedProviderKey("retailcrm-feed")).toBe("fd_retailcrm-feed_default")
    expect(feedProviderKey("retailcrm-feed", "second")).toBe("fd_retailcrm-feed_second")
  })
})

describe("load-providers", () => {
  it("registers nothing without providers", async () => {
    expect((await load([])).size).toBe(0)
  })

  it("keeps the feeds of a registration without options.id in the module", async () => {
    const registrations = await load([{}])
    expect(registrations.get("fd_test-feed_default")).toMatchObject({
      provider_id: "fd_test-feed_default",
      identifier: "test-feed",
      instance_id: "default",
      integration_id: null,
      integration_instance_id: null,
    })
  })

  it("links a registration with options.id to the integration of the same identifier", async () => {
    const registrations = await load([{ id: "main", options: { id: "shop-1", extra: 1 } }])
    const registration = registrations.get("fd_test-feed_main")
    expect(registration).toMatchObject({
      integration_id: "int_test-feed_shop-1",
      integration_instance_id: "shop-1",
    })
    expect((registration?.provider as TestProvider).optionsForTest()).toEqual({
      id: "shop-1",
      extra: 1,
    })
  })

  it("refuses two registrations with one key", async () => {
    await expect(load([{}, { id: "default" }])).rejects.toThrow(
      '"fd_test-feed_default" is registered more than once'
    )
  })

  it("refuses two registrations of one integration", async () => {
    await expect(
      load([
        { id: "a", options: { id: "shop" } },
        { id: "b", options: { id: "shop" } },
      ])
    ).rejects.toThrow('"int_test-feed_shop" is linked to more than one feed')
  })

  it("allows one integration id for two formats", async () => {
    const registrations = await load([
      { options: { id: "shop" } },
      { service: OtherProvider, options: { id: "shop" } },
    ])
    expect([...registrations.values()].map((r) => r.integration_id)).toEqual([
      "int_test-feed_shop",
      "int_other-feed_shop",
    ])
  })

  it.each(["", "  ", 1, null, {}])("refuses options.id %p", async (id) => {
    await expect(load([{ options: { id } }])).rejects.toThrow("options.id must be the id")
  })

  it("refuses a provider without an identifier", async () => {
    class Nameless extends TestProvider {
      static identifier = undefined as unknown as string
    }
    await expect(load([{ service: Nameless }])).rejects.toThrow("static identifier")
  })

  it("lets the provider refuse its options", async () => {
    class Strict extends TestProvider {
      static validateOptions() {
        throw new Error("no such option")
      }
    }
    await expect(load([{ service: Strict }])).rejects.toThrow("no such option")
  })
})

describe("FeedModuleService registrations", () => {
  const find = (registrations: Map<string, FeedRegistration>, feed: any) =>
    FeedModuleService.prototype.findFeedRegistration.call(
      { registrations_: registrations } as any,
      feed
    )

  it("finds the registration of a feed only when the mode matches too", async () => {
    const own = await load([{}])
    const linked = await load([{ options: { id: "shop" } }])
    const ownFeed = { provider_id: "fd_test-feed_default", integration_id: null }
    const linkedFeed = {
      provider_id: "fd_test-feed_default",
      integration_id: "int_test-feed_shop",
    }

    expect(find(own, ownFeed)?.identifier).toBe("test-feed")
    expect(find(linked, linkedFeed)?.identifier).toBe("test-feed")
    expect(find(own, linkedFeed)).toBeUndefined()
    expect(find(linked, ownFeed)).toBeUndefined()
    expect(find(own, { ...ownFeed, provider_id: "fd_gone_default" })).toBeUndefined()
  })
})
