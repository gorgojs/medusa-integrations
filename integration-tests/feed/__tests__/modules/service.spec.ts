import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { FEED_MODULE } from "@gorgo/medusa-feed/modules/feed"
import path from "path"

const resolve = path.dirname(require.resolve("@gorgo/medusa-feed/modules/feed"))

jest.setTimeout(120 * 1000)

moduleIntegrationTestRunner<any>({
  moduleName: FEED_MODULE,
  resolve,
  testSuite: ({ service }) => {
    describe("FeedModuleService", () => {
      it("creates a feed with the defaults", async () => {
        const created = await service.createFeeds({
          provider_id: "fd_test_default",
          title: "A",
        })

        expect(created).toMatchObject({
          provider_id: "fd_test_default",
          integration_id: null,
          title: "A",
          file_name: null,
          file_key: null,
          is_active: false,
          schedule: 30,
          settings: null,
          last_export_at: null,
          last_error: null,
          last_error_at: null,
          metadata: null,
        })
        // Ids of feed-yandex 0.4.0 have no prefix, and they are part of the public link.
        expect(created.id).toMatch(/^[0-9A-Z]{26}$/)
      })

      it("keeps one feed per integration", async () => {
        const feed = {
          provider_id: "fd_test_default",
          integration_id: "int_test_main",
        }
        const first = await service.createFeeds(feed)

        await expect(service.createFeeds(feed)).rejects.toThrow()

        await service.softDeleteFeeds([first.id])
        const second = await service.createFeeds(feed)
        expect(second.id).not.toBe(first.id)
      })

      it("allows many feeds without an integration", async () => {
        await service.createFeeds([
          { provider_id: "fd_test_default", title: "A" },
          { provider_id: "fd_test_default", title: "B" },
        ])
        expect(await service.listFeeds()).toHaveLength(2)
      })
    })
  },
})
