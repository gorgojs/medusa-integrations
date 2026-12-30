jest.mock("@gorgo/telemetry", () => ({
  createTelemetryClient: () => ({ track: () => {} }),
}))

import { asValue } from "@medusajs/framework/awilix"

import { FEED_MODULE } from "../../modules/feed"
import { makeContainer, makeFeed, manyProducts } from "../../workflows/__tests__/fakes"
import runFeedsJob, { config } from "../run-feeds"

describe("run-feeds job", () => {
  it("runs every minute", () => {
    expect(config).toEqual({ name: "run-feeds", schedule: "* * * * *" })
  })

  it("logs what it generated", async () => {
    const { container, logger } = makeContainer({
      feeds: [makeFeed()],
      catalog: { products: manyProducts(3) },
    })
    await runFeedsJob(container)
    expect(logger.info).toHaveBeenCalledWith("Feeds generated: 1, items: 3")
  })

  it("stays quiet when no feed was due", async () => {
    const { container, logger } = makeContainer({ feeds: [makeFeed({ is_active: false })] })
    await runFeedsJob(container)
    expect(logger.info).not.toHaveBeenCalled()
  })

  it("stops with an error when another module took the `feed` key", async () => {
    const { container, logger, query } = makeContainer({ feeds: [makeFeed()] })
    // feed-yandex 0.4.0 registers its own service under this key.
    container.register({ [FEED_MODULE]: asValue({ listFeeds: async () => [] }) })
    await runFeedsJob(container)
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("@gorgo/medusa-feed-yandex"))
    expect(query.graph).not.toHaveBeenCalled()
  })
})
