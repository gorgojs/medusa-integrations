import fs from "fs"
import path from "path"

import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import { runRetailcrmFeedsWorkflow } from "@gorgo/medusa-feed-retailcrm/workflows"
import { RETAILCRM_FEED_MODULE } from "@gorgo/medusa-feed-retailcrm/modules/retailcrm-feed"

import { createAdminHeaders } from "../helpers/admin"
import { seedCatalog, type SeededCatalog } from "../helpers/catalog"
import {
  createFeed,
  downloadFeed,
  feedSettings,
  fileExists,
  launchFeed,
  removeUploads,
} from "../helpers/feed"
import { parseIcml } from "../helpers/xml"

jest.setTimeout(300 * 1000)

const HOUR = 60 * 60 * 1000

/** Keys of the files of a feed in the upload dir, unfinished ones included. */
const filesOf = (fileName: string) =>
  fs
    .readdirSync(path.resolve(process.cwd(), "static"))
    .filter((key) => key.endsWith(`-${fileName}.xml`))

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("regeneration of a RetailCRM feed", () => {
      let headers: Record<string, string>
      let catalog: SeededCatalog

      beforeAll(async () => {
        const container = getContainer()
        headers = await createAdminHeaders(container)
        catalog = await seedCatalog(container)
      })

      afterAll(removeUploads)

      const titleOf = (xml: string, variantId: string) =>
        parseIcml(xml).offers.find((offer) => offer["@_id"] === variantId)?.name

      const renameProduct = (title: string) =>
        updateProductsWorkflow(getContainer()).run({
          input: { products: [{ id: catalog.priced.id, title }] },
        })

      it("changes the file after a product changes and deletes the previous file", async () => {
        const feed = await createFeed(api, headers, {
          title: "Regenerated",
          file_name: "regenerated",
          settings: feedSettings(catalog.salesChannelId),
        })

        const first = await launchFeed(api, headers, feed.id)
        expect(first.status).toBe(200)
        expect(first.data.result.status).toBe("generated")
        const firstKey = first.data.result.file_key
        expect(first.data.result.previous_file_key).toBeNull()
        expect(fileExists(firstKey)).toBe(true)

        const before = await downloadFeed(api, feed.id, "regenerated")
        expect(before.status).toBe(200)
        expect(titleOf(before.data, catalog.priced.variantId)).toBe("Product 000")

        await renameProduct("Renamed product")

        const second = await launchFeed(api, headers, feed.id)
        expect(second.status).toBe(200)
        expect(second.data.result.status).toBe("generated")
        const secondKey = second.data.result.file_key
        expect(secondKey).not.toBe(firstKey)
        expect(second.data.result.previous_file_key).toBe(firstKey)
        expect(second.data.retailcrm_feed.file_key).toBe(secondKey)

        expect(fileExists(secondKey)).toBe(true)
        expect(fileExists(firstKey)).toBe(false)

        const after = await downloadFeed(api, feed.id, "regenerated")
        expect(after.status).toBe(200)
        expect(titleOf(after.data, catalog.priced.variantId)).toBe(
          "Renamed product"
        )
        expect(after.data).not.toBe(before.data)
      })

      it("regenerates the feeds that are due when run with no ids, and only those", async () => {
        const container = getContainer()
        const service: any = container.resolve(RETAILCRM_FEED_MODULE)
        const settings = feedSettings(catalog.salesChannelId)

        const due = await createFeed(api, headers, {
          title: "Due",
          file_name: "due",
          is_active: true,
          schedule: 60,
          settings,
        })
        const fresh = await createFeed(api, headers, {
          title: "Fresh",
          file_name: "fresh",
          is_active: true,
          schedule: 60,
          settings,
        })
        const inactive = await createFeed(api, headers, {
          title: "Inactive",
          file_name: "inactive",
          is_active: false,
          schedule: 60,
          settings,
        })

        const dueFirst = await launchFeed(api, headers, due.id)
        const freshFirst = await launchFeed(api, headers, fresh.id)
        const inactiveFirst = await launchFeed(api, headers, inactive.id)
        const dueKey = dueFirst.data.result.file_key
        const freshKey = freshFirst.data.result.file_key
        const inactiveKey = inactiveFirst.data.result.file_key

        // The schedule of "due" has passed, the one of "fresh" has not.
        await service.updateRetailcrmFeeds([
          { id: due.id, last_export_at: new Date(Date.now() - 2 * HOUR) },
          { id: inactive.id, last_export_at: new Date(Date.now() - 2 * HOUR) },
        ])
        await renameProduct("Renamed by the schedule")

        const { result } = await runRetailcrmFeedsWorkflow(container).run({
          input: { ids: [] },
        })

        expect(result).toHaveLength(1)
        expect(result[0]).toMatchObject({
          id: due.id,
          status: "generated",
          previous_file_key: dueKey,
        })
        const newKey = (result[0] as any).file_key
        expect(newKey).not.toBe(dueKey)

        expect(fileExists(newKey)).toBe(true)
        expect(fileExists(dueKey)).toBe(false)
        expect(fileExists(freshKey)).toBe(true)
        expect(fileExists(inactiveKey)).toBe(true)

        const stored = await service.listRetailcrmFeeds({
          id: [due.id, fresh.id, inactive.id],
        })
        const byId = new Map(stored.map((feed: any) => [feed.id, feed]))
        expect((byId.get(due.id) as any).file_key).toBe(newKey)
        expect((byId.get(fresh.id) as any).file_key).toBe(freshKey)
        expect((byId.get(inactive.id) as any).file_key).toBe(inactiveKey)
        expect(
          new Date((byId.get(due.id) as any).last_export_at).getTime()
        ).toBeGreaterThan(Date.now() - HOUR)

        const dueFile = await downloadFeed(api, due.id, "due")
        expect(titleOf(dueFile.data, catalog.priced.variantId)).toBe(
          "Renamed by the schedule"
        )
        const freshFile = await downloadFeed(api, fresh.id, "fresh")
        expect(titleOf(freshFile.data, catalog.priced.variantId)).toBe(
          "Product 000"
        )
      })

      it("generates nothing when no feed is due", async () => {
        const container = getContainer()

        const { result } = await runRetailcrmFeedsWorkflow(container).run({
          input: { ids: [] },
        })

        expect(result).toEqual([])
      })

      it("records the error, keeps the previous file and leaves no unfinished file when generation fails", async () => {
        const container = getContainer()
        const service: any = container.resolve(RETAILCRM_FEED_MODULE)

        const feed = await createFeed(api, headers, {
          title: "Fails later",
          file_name: `fails-later-${Date.now()}`,
          settings: feedSettings(catalog.salesChannelId),
        })
        const first = await launchFeed(api, headers, feed.id)
        const firstKey = first.data.result.file_key
        expect(filesOf(feed.file_name)).toEqual([firstKey])

        // The project hook throws while this variable is set.
        process.env.RETAILCRM_TEST_HOOK_FAIL = "1"
        let second: any
        try {
          second = await launchFeed(api, headers, feed.id)
        } finally {
          delete process.env.RETAILCRM_TEST_HOOK_FAIL
        }

        expect(second.status).toBe(200)
        expect(second.data.result).toMatchObject({ id: feed.id, status: "failed" })
        expect(second.data.result.error).toMatch(/hook failed on purpose/)
        expect(second.data.retailcrm_feed.file_key).toBe(firstKey)
        expect(second.data.retailcrm_feed.last_error).toMatch(/hook failed on purpose/)
        expect(second.data.retailcrm_feed.last_error_at).toBeTruthy()

        expect(fileExists(firstKey)).toBe(true)
        expect(filesOf(feed.file_name)).toEqual([firstKey])
        const stored = await service.retrieveRetailcrmFeed(feed.id)
        expect(stored.file_key).toBe(firstKey)

        // The next run succeeds and clears the error.
        const third = await launchFeed(api, headers, feed.id)
        expect(third.data.result.status).toBe("generated")
        expect(third.data.retailcrm_feed.last_error).toBeNull()
        expect(third.data.retailcrm_feed.last_error_at).toBeNull()
        expect(fileExists(firstKey)).toBe(false)
      })
    })
  },
})
