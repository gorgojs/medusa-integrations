import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { RETAILCRM_FEED_MODULE } from "@gorgo/medusa-feed-retailcrm/modules/retailcrm-feed"
import path from "path"

const resolve = path.dirname(
  require.resolve("@gorgo/medusa-feed-retailcrm/modules/retailcrm-feed")
)

const settings = {
  shop_name: "Shop name",
  company: "Company name",
  sales_channel_id: "sc_1",
  currency_code: "rub",
  product_url_template: "https://shop.example/products/{handle}",
  weight_unit: "g",
  dimension_unit: "cm",
}

moduleIntegrationTestRunner({
  moduleName: RETAILCRM_FEED_MODULE,
  resolve,
  testSuite: ({ service }) => {
    describe("RetailcrmFeedModuleService", () => {
      it("creates a feed with the defaults", async () => {
        const created = await service.createRetailcrmFeeds({
          title: "Feed to create",
          file_name: "feed-to-create",
        })

        expect(created).toMatchObject({
          id: expect.stringMatching(/^rcfeed_/),
          title: "Feed to create",
          file_name: "feed-to-create",
          file_key: null,
          is_active: false,
          schedule: 30,
          settings: null,
          last_export_at: null,
          last_error: null,
          last_error_at: null,
        })
      })

      it("keeps the settings as given", async () => {
        const created = await service.createRetailcrmFeeds({
          title: "Feed with settings",
          file_name: "feed-with-settings",
          is_active: true,
          schedule: 60,
          settings,
        })
        const retrieved = await service.retrieveRetailcrmFeed(created.id)

        expect(retrieved).toMatchObject({
          is_active: true,
          schedule: 60,
          settings,
        })
      })

      it("lists feeds by filter", async () => {
        const active = await service.createRetailcrmFeeds({
          title: "Active",
          file_name: "active",
          is_active: true,
        })
        await service.createRetailcrmFeeds({
          title: "Inactive",
          file_name: "inactive",
          is_active: false,
        })

        const feeds = await service.listRetailcrmFeeds({ is_active: true })

        expect(feeds.map((feed: any) => feed.id)).toEqual([active.id])
      })

      it("retrieves a feed and throws for an unknown id", async () => {
        const created = await service.createRetailcrmFeeds({
          title: "Feed to retrieve",
          file_name: "feed-to-retrieve",
        })

        const retrieved = await service.retrieveRetailcrmFeed(created.id)
        expect(retrieved.id).toBe(created.id)

        await expect(
          service.retrieveRetailcrmFeed("rcfeed_missing")
        ).rejects.toMatchObject({ type: "not_found" })
      })

      it("updates a feed, the result of a run included", async () => {
        const created = await service.createRetailcrmFeeds({
          title: "Feed to update",
          file_name: "feed-to-update",
          settings,
        })
        const exportedAt = new Date("2026-01-02T03:04:05.000Z")

        const [updated] = await service.updateRetailcrmFeeds([
          {
            id: created.id,
            title: "Updated feed",
            is_active: true,
            schedule: 120,
            settings: { ...settings, company: "Updated company" },
            file_key: "01ABC-feed-to-update.xml",
            last_export_at: exportedAt,
            last_error: null,
          },
        ])

        expect(updated).toMatchObject({
          id: created.id,
          title: "Updated feed",
          is_active: true,
          schedule: 120,
          settings: { ...settings, company: "Updated company" },
          file_key: "01ABC-feed-to-update.xml",
        })
        expect(new Date(updated.last_export_at).toISOString()).toBe(
          exportedAt.toISOString()
        )

        const [failed] = await service.updateRetailcrmFeeds([
          { id: created.id, last_error: "Boom", last_error_at: exportedAt },
        ])
        expect(failed).toMatchObject({
          file_key: "01ABC-feed-to-update.xml",
          last_error: "Boom",
        })
      })

      it("soft-deletes a feed and restores it", async () => {
        const created = await service.createRetailcrmFeeds({
          title: "Feed to soft-delete",
          file_name: "feed-to-soft-delete",
        })

        await service.softDeleteRetailcrmFeeds(created.id)
        expect(await service.listRetailcrmFeeds({ id: [created.id] })).toHaveLength(0)

        await service.restoreRetailcrmFeeds(created.id)
        expect(await service.listRetailcrmFeeds({ id: [created.id] })).toHaveLength(1)
      })

      it("deletes a feed", async () => {
        const created = await service.createRetailcrmFeeds({
          title: "Feed to delete",
          file_name: "feed-to-delete",
        })

        await service.deleteRetailcrmFeeds(created.id)

        expect(await service.listRetailcrmFeeds({ id: [created.id] })).toHaveLength(0)
      })
    })
  },
})

jest.setTimeout(60 * 1000)
