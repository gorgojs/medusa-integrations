import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { RETAILCRM_FEED_MODULE } from "@gorgo/medusa-feed-retailcrm/modules/retailcrm-feed"

import { createAdminHeaders } from "../../helpers/admin"
import { createFeed, downloadFeed, launchFeed, removeUploads } from "../../helpers/feed"
import { parseIcml } from "../../helpers/xml"

jest.setTimeout(120 * 1000)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("GET /retailcrm-feeds/:id/:fileName", () => {
      const failure = { validateStatus: () => true }

      afterAll(removeUploads)

      it("returns 404 for a feed that does not exist", async () => {
        const res = await api.get("/retailcrm-feeds/rcfeed_missing/feed.xml", failure)

        expect(res.status).toBe(404)
      })

      it("returns 404 for a feed without a file", async () => {
        const service: any = getContainer().resolve(RETAILCRM_FEED_MODULE)
        const created = await service.createRetailcrmFeeds({
          title: "Feed without a file",
          file_name: "no-file",
          is_active: false,
          schedule: 30,
        })

        const res = await api.get(`/retailcrm-feeds/${created.id}/no-file.xml`, failure)

        expect(res.status).toBe(404)
      })

      it("returns 404 for a name that is not the feed's file name", async () => {
        const headers = await createAdminHeaders(getContainer())
        const feed = await createFeed(api, headers, {
          title: "Named",
          file_name: "named",
          settings: { sales_channel_id: "sc_none", currency_code: "rub" },
        })
        const launched = await launchFeed(api, headers, feed.id)
        expect(launched.data.result.status).toBe("generated")
        expect((await downloadFeed(api, feed.id, "named")).status).toBe(200)

        for (const name of ["other.xml", "named", "named.xml.gz", "named.XML"]) {
          const res = await api.get(`/retailcrm-feeds/${feed.id}/${name}`, failure)
          expect(res.status).toBe(404)
        }
      })

      it("streams the file without authentication when the name matches", async () => {
        const headers = await createAdminHeaders(getContainer())
        const feed = await createFeed(api, headers, {
          title: "Public",
          file_name: "public",
          settings: {
            shop_name: "Public shop",
            sales_channel_id: "sc_none",
            currency_code: "rub",
          },
        })
        await launchFeed(api, headers, feed.id)

        const res = await downloadFeed(api, feed.id, "public")

        expect(res.status).toBe(200)
        expect(res.headers["content-type"]).toBe("application/xml; charset=utf-8")
        expect(res.headers["content-disposition"]).toBe(
          'inline; filename="public.xml"'
        )
        expect(parseIcml(res.data).name).toBe("Public shop")
      })

      it("returns 404 after the file is deleted", async () => {
        const headers = await createAdminHeaders(getContainer())
        const feed = await createFeed(api, headers, {
          title: "Deleted file",
          file_name: "deleted-file",
          settings: { sales_channel_id: "sc_none", currency_code: "rub" },
        })
        const launched = await launchFeed(api, headers, feed.id)
        expect(launched.data.result.status).toBe("generated")
        expect((await downloadFeed(api, feed.id, "deleted-file")).status).toBe(200)

        const deleted = await api.post(
          `/admin/retailcrm-feeds/${feed.id}/delete-file`,
          {},
          { headers }
        )
        expect(deleted.status).toBe(200)

        const res = await downloadFeed(api, feed.id, "deleted-file")

        expect(res.status).toBe(404)
      })
    })
  },
})
