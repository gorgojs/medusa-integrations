jest.mock(
  "@gorgo/telemetry",
  () => ({ createTelemetryClient: () => ({ track: () => {} }) }),
  { virtual: true }
)

import job, { config } from "../run-retailcrm-feeds"
import { makeContainer, makeFeed, manyProducts } from "../../workflows/__tests__/fakes"

describe("run-retailcrm-feeds job", () => {
  it("runs every minute", () => {
    expect(config).toEqual({ name: "run-retailcrm-feeds", schedule: "* * * * *" })
  })

  it("generates the due feeds and logs how many and their offers", async () => {
    const { container, fileService, logger } = makeContainer({
      feeds: [
        makeFeed({ id: "rcfeed_a", file_name: "a" }),
        makeFeed({ id: "rcfeed_b", file_name: "b", last_export_at: new Date(Date.now() - 45 * 60 * 1000) }),
        makeFeed({ id: "rcfeed_off", is_active: false }),
      ],
      catalog: { products: manyProducts(3) },
    })

    await job(container as any)

    expect(fileService.files.size).toBe(2)
    expect(logger.info).toHaveBeenCalledWith("RetailCRM feeds generated: 2, offers: 6")
  })

  it("stays silent when no feed is due", async () => {
    const { container, fileService, logger } = makeContainer({
      feeds: [makeFeed({ last_export_at: new Date(Date.now() - 5 * 60 * 1000) })],
    })

    await job(container as any)

    expect(fileService.getUploadStream).not.toHaveBeenCalled()
    expect(logger.info).not.toHaveBeenCalled()
  })

  it("does not log info when every due feed failed", async () => {
    const { container, logger } = makeContainer({ feeds: [makeFeed({ settings: null })] })

    await job(container as any)

    expect(logger.info).not.toHaveBeenCalled()
    expect(logger.error).toHaveBeenCalled()
  })
})
