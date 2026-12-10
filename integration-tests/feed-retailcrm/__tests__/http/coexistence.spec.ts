import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { FEED_MODULE } from "@gorgo/medusa-feed-yandex/modules/feed"
import { RETAILCRM_FEED_MODULE } from "@gorgo/medusa-feed-retailcrm/modules/retailcrm-feed"

import { createAdminHeaders } from "../helpers/admin"
import { createFeed, downloadFeed, launchFeed, removeUploads } from "../helpers/feed"
import { parseIcml } from "../helpers/xml"

jest.setTimeout(120 * 1000)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer, dbConnection }) => {
    describe("feed-yandex and feed-retailcrm in one application", () => {
      let headers: Record<string, string>

      beforeEach(async () => {
        headers = await createAdminHeaders(getContainer())
      })

      afterAll(removeUploads)

      it("answers on /admin/feeds and on /admin/retailcrm-feeds", async () => {
        const yandex = await api.get("/admin/feeds", { headers })
        const retailcrm = await api.get("/admin/retailcrm-feeds", { headers })

        expect(yandex.status).toBe(200)
        expect(Array.isArray(yandex.data.feeds)).toBe(true)
        expect(retailcrm.status).toBe(200)
        expect(Array.isArray(retailcrm.data.retailcrm_feeds)).toBe(true)
      })

      it("keeps each package's feeds in its own table", async () => {
        const { rows } = await dbConnection.raw(
          `select table_name from information_schema.tables
           where table_schema = 'public' and table_name in ('feed', 'retailcrm_feed')`
        )
        expect(rows.map((row: any) => row.table_name).sort()).toEqual([
          "feed",
          "retailcrm_feed",
        ])

        const container = getContainer()
        const yandexService: any = container.resolve(FEED_MODULE)
        const retailcrmService: any = container.resolve(RETAILCRM_FEED_MODULE)
        expect(yandexService).not.toBe(retailcrmService)

        await yandexService.createFeeds({
          title: "Yandex only",
          file_name: "yandex-only",
          schedule: 30,
        })
        await retailcrmService.createRetailcrmFeeds({
          title: "RetailCRM only",
          file_name: "retailcrm-only",
          schedule: 30,
        })

        const yandexList = await api.get("/admin/feeds", { headers })
        const retailcrmList = await api.get("/admin/retailcrm-feeds", { headers })

        expect(yandexList.data.feeds.map((feed: any) => feed.title)).toEqual([
          "Yandex only",
        ])
        expect(
          retailcrmList.data.retailcrm_feeds.map((feed: any) => feed.title)
        ).toEqual(["RetailCRM only"])
      })

      it("generates the feed of each package", async () => {
        const yandexCreated = await api.post(
          "/admin/feeds",
          {
            feeds: [
              {
                title: "Yandex feed",
                file_name: "yandex-feed",
                is_active: true,
                schedule: 30,
                settings: {
                  name: "Yandex shop",
                  company: "Company",
                  url: "https://example.com",
                },
              },
            ],
          },
          { headers }
        )
        const yandexFeed = yandexCreated.data.feed

        const retailcrmFeed = await createFeed(api, headers, {
          title: "RetailCRM feed",
          file_name: "retailcrm-feed",
          settings: {
            shop_name: "RetailCRM shop",
            sales_channel_id: "sc_none",
            currency_code: "rub",
          },
        })

        const yandexLaunch = await api.post(
          `/admin/feeds/${yandexFeed.id}/launch`,
          {},
          { headers }
        )
        const retailcrmLaunch = await launchFeed(api, headers, retailcrmFeed.id)

        expect(yandexLaunch.status).toBe(200)
        expect(retailcrmLaunch.status).toBe(200)
        expect(retailcrmLaunch.data.result.status).toBe("generated")

        const yandexFile = await api.get(`/feeds/${yandexFeed.id}/yandex-feed.xml`, {
          responseType: "text",
          transformResponse: (data: string) => data,
        })
        expect(yandexFile.status).toBe(200)
        expect(yandexFile.data).toContain("<yml_catalog")

        const retailcrmFile = await downloadFeed(api, retailcrmFeed.id, "retailcrm-feed")
        expect(retailcrmFile.status).toBe(200)
        expect(parseIcml(retailcrmFile.data).name).toBe("RetailCRM shop")

        // A feed's public link answers only for its own package.
        const wrong = await api.get(`/retailcrm-feeds/${yandexFeed.id}/yandex-feed.xml`, {
          validateStatus: () => true,
        })
        expect(wrong.status).toBe(404)
        const wrongYandex = await api.get(
          `/feeds/${retailcrmFeed.id}/retailcrm-feed.xml`,
          { validateStatus: () => true }
        )
        expect(wrongYandex.status).toBe(404)
      })
    })
  },
})
