import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { runFeedsWorkflow } from "@gorgo/medusa-feed/workflows"

import { createAdminHeaders } from "../helpers/admin"
import { seedCatalog, type SeededCatalog } from "../helpers/catalog"
import {
  createFeed,
  downloadFeed,
  feedSettings,
  fileExists,
  INTEGRATION_ID,
  launchFeed,
  LINKED_PROVIDER_ID,
  PROVIDER_ID,
  removeUploads,
} from "../helpers/feed"
import { parseIcml } from "../helpers/xml"

jest.setTimeout(300 * 1000)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("a RetailCRM feed set up in the Integration Module", () => {
      let headers: Record<string, string>
      let catalog: SeededCatalog

      const failure = { validateStatus: () => true }
      const integrationUrl = `/admin/integrations/${INTEGRATION_ID}`

      beforeAll(async () => {
        const container = getContainer()
        headers = await createAdminHeaders(container)
        catalog = await seedCatalog(container)
      })

      afterAll(removeUploads)

      const saveIntegration = (values: Record<string, unknown> = {}) =>
        api.post(
          integrationUrl,
          {
            values: {
              file_name: "linked",
              schedule: 60,
              ...feedSettings(catalog.salesChannelId),
              ...values,
            },
          },
          { headers }
        )

      const setEnabled = (is_enabled: boolean) =>
        api.post(`${integrationUrl}/enable`, { is_enabled }, { headers })

      /** What the job does every minute. */
      const run = async (ids: string[] = []) => {
        const { result } = await runFeedsWorkflow(getContainer()).run({ input: { ids } })
        return result
      }

      const listFeeds = async (query = "") => {
        const res = await api.get(`/admin/feeds${query}`, { headers })
        return res.data.feeds as Record<string, any>[]
      }

      const generateLinked = async () => {
        await saveIntegration()
        await run()
        const [feed] = await listFeeds("?linked=true")
        return feed
      }

      it("creates no feed before the integration is saved", async () => {
        expect(await run()).toEqual([])
        expect(await listFeeds()).toEqual([])
      })

      it("shows the feed's settings on the integration's page", async () => {
        const res = await api.get(integrationUrl, { headers })

        expect(res.data.descriptor).toMatchObject({
          category: "feed",
          identifier: "retailcrm-feed",
        })
        const fields = res.data.descriptor.sections.flatMap((section: any) =>
          section.fields.map(({ name }: any) => name)
        )
        expect(fields).toEqual(
          expect.arrayContaining(["file_name", "schedule", "sales_channel_id"])
        )
      })

      it("generates the feed on the next run after the integration is saved", async () => {
        await saveIntegration()

        const result = await run()

        expect(result).toHaveLength(1)
        expect(result[0]).toMatchObject({
          status: "generated",
          products: catalog.channelProductCount,
          items: catalog.channelVariantCount,
        })

        const feeds = await listFeeds()
        expect(feeds).toHaveLength(1)
        expect(feeds[0]).toMatchObject({
          id: result[0].id,
          provider_id: LINKED_PROVIDER_ID,
          integration_id: INTEGRATION_ID,
          provider_connected: true,
          public_path: `/feeds/${result[0].id}/linked.xml`,
          file_name: "linked",
          schedule: 60,
          is_active: true,
          last_error: null,
        })

        const file = await downloadFeed(api, result[0].id, "linked")
        expect(file.status).toBe(200)
        const icml = parseIcml(file.data)
        expect(icml.name).toBe("Test shop")
        expect(icml.offers).toHaveLength(catalog.channelVariantCount)
        expect(icml.offers[0].vendor).toBe("Gorgo Test Vendor")
      })

      it("waits for the schedule before it generates again", async () => {
        await generateLinked()

        expect(await run()).toEqual([])
      })

      it("takes changed settings from the integration", async () => {
        const feed = await generateLinked()

        await saveIntegration({ file_name: "renamed", shop_name: "Renamed shop" })
        const [result] = await run([feed.id])

        expect(result).toMatchObject({ id: feed.id, status: "generated" })
        expect((await downloadFeed(api, feed.id, "linked")).status).toBe(404)
        const file = await downloadFeed(api, feed.id, "renamed")
        expect(parseIcml(file.data).name).toBe("Renamed shop")
      })

      it("is generated from the Admin API too, but is not changed or deleted there", async () => {
        const feed = await generateLinked()

        const launched = await launchFeed(api, headers, feed.id)
        expect(launched.status).toBe(200)
        expect(launched.data.result.status).toBe("generated")

        // The title is the only field the integration does not have.
        const titled = await api.post(
          `/admin/feeds/${feed.id}`,
          { title: "For RetailCRM" },
          { headers }
        )
        expect(titled.data.feed.title).toBe("For RetailCRM")

        const updated = await api.post(
          `/admin/feeds/${feed.id}`,
          { schedule: 10 },
          { headers, ...failure }
        )
        expect(updated.status).toBe(400)
        expect(updated.data.message).toContain(INTEGRATION_ID)

        const deleted = await api.delete(`/admin/feeds/${feed.id}`, {
          headers,
          ...failure,
        })
        expect(deleted.status).toBe(400)
        expect(await listFeeds()).toHaveLength(1)
      })

      it("stops generating when the integration is disabled and goes on when it is enabled", async () => {
        const feed = await generateLinked()

        await setEnabled(false)
        expect(await run()).toEqual([])
        expect((await listFeeds())[0]).toMatchObject({ id: feed.id, is_active: false })
        // RetailCRM keeps reading the last file.
        expect((await downloadFeed(api, feed.id, "linked")).status).toBe(200)

        const launched = await launchFeed(api, headers, feed.id)
        expect(launched.status).toBe(400)

        await setEnabled(true)
        await run()
        expect((await listFeeds())[0]).toMatchObject({
          id: feed.id,
          is_active: true,
          last_error: null,
        })
      })

      it("deletes the feed and its file after the integration is deleted", async () => {
        const feed = await generateLinked()
        expect(fileExists(feed.file_key)).toBe(true)

        await api.delete(integrationUrl, { headers })
        expect(await run()).toEqual([])

        expect(await listFeeds()).toEqual([])
        expect(fileExists(feed.file_key)).toBe(false)
        expect((await downloadFeed(api, feed.id, "linked")).status).toBe(404)

        // Set up again, it is a new feed.
        const next = await generateLinked()
        expect(next.id).not.toBe(feed.id)
        expect(next.is_active).toBe(true)
      })

      it("keeps the feeds of both modes apart", async () => {
        const linked = await generateLinked()
        const own = await createFeed(api, headers, {
          title: "Own",
          file_name: "own",
        })

        const ids = async (query: string) => (await listFeeds(query)).map(({ id }) => id)
        expect(await ids("?linked=true")).toEqual([linked.id])
        expect(await ids("?linked=false")).toEqual([own.id])
        expect((await ids("")).sort()).toEqual([linked.id, own.id].sort())
        expect(await ids(`?provider_id=${PROVIDER_ID}`)).toEqual([own.id])
        expect(await ids(`?provider_id=${LINKED_PROVIDER_ID}&linked=false`)).toEqual([])
        expect(await ids(`?integration_id=${INTEGRATION_ID}`)).toEqual([linked.id])
      })

      it("refuses to create a feed for the linked registration", async () => {
        const res = await api.post(
          "/admin/feeds",
          { provider_id: LINKED_PROVIDER_ID, title: "Second", file_name: "second" },
          { headers, ...failure }
        )

        expect(res.status).toBe(400)
        expect(await listFeeds()).toEqual([])
      })

      it("lists both registrations with the format's descriptor", async () => {
        const res = await api.get("/admin/feeds/providers", { headers })

        expect(res.data.providers).toHaveLength(2)
        expect(res.data.providers).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              provider_id: PROVIDER_ID,
              integration_id: null,
              error: null,
            }),
            expect.objectContaining({
              provider_id: LINKED_PROVIDER_ID,
              integration_id: INTEGRATION_ID,
              error: null,
            }),
          ])
        )
      })
    })
  },
})
