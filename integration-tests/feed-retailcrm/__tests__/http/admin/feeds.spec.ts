import { medusaIntegrationTestRunner } from "@medusajs/test-utils"

import { createAdminHeaders } from "../../helpers/admin"
import {
  createFeed,
  downloadFeed,
  fileExists,
  launchFeed,
  PROVIDER_ID,
  removeUploads,
} from "../../helpers/feed"

jest.setTimeout(120 * 1000)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("/admin/feeds", () => {
      let headers: Record<string, string>

      const failure = { validateStatus: () => true }

      beforeEach(async () => {
        headers = await createAdminHeaders(getContainer())
      })

      afterAll(removeUploads)

      it("requires authentication", async () => {
        const res = await api.get("/admin/feeds", failure)

        expect(res.status).toBe(401)
      })

      describe("GET /admin/feeds", () => {
        it("returns an empty list", async () => {
          const res = await api.get("/admin/feeds", { headers })

          expect(res.status).toBe(200)
          expect(res.data).toEqual({
            feeds: [],
            count: 0,
            limit: 20,
            offset: 0,
          })
        })

        it("lists feeds, newest first, with pagination", async () => {
          await createFeed(api, headers, { title: "First", file_name: "first" })
          await createFeed(api, headers, { title: "Second", file_name: "second" })

          const all = await api.get("/admin/feeds", { headers })
          expect(all.data.count).toBe(2)
          expect(all.data.feeds.map((feed: any) => feed.title)).toEqual([
            "Second",
            "First",
          ])

          const page = await api.get("/admin/feeds?limit=1&offset=1", {
            headers,
          })
          expect(page.data.count).toBe(2)
          expect(page.data.limit).toBe(1)
          expect(page.data.offset).toBe(1)
          expect(page.data.feeds).toHaveLength(1)
          expect(page.data.feeds[0].title).toBe("First")
        })

        it("finds no linked feeds when there are none", async () => {
          await createFeed(api, headers, { title: "Own", file_name: "own" })

          const linked = await api.get("/admin/feeds?linked=true", { headers })
          expect(linked.data).toMatchObject({ feeds: [], count: 0 })

          const own = await api.get("/admin/feeds?linked=false", { headers })
          expect(own.data.count).toBe(1)
        })
      })

      describe("POST /admin/feeds", () => {
        it("creates a feed from a flat body with defaults", async () => {
          const res = await api.post(
            "/admin/feeds",
            { provider_id: PROVIDER_ID, title: "Main feed", file_name: "main-feed" },
            { headers }
          )

          expect(res.status).toBe(200)
          expect(res.data.feed).toMatchObject({
            id: expect.any(String),
            provider_id: PROVIDER_ID,
            integration_id: null,
            provider_connected: true,
            public_path: null,
            title: "Main feed",
            file_name: "main-feed",
            file_key: null,
            is_active: false,
            schedule: 30,
            last_export_at: null,
            last_error: null,
            last_error_at: null,
          })
        })

        it("stores the schedule, the activity and the settings", async () => {
          const feed = await createFeed(api, headers, {
            title: "With settings",
            file_name: "with_settings",
            is_active: true,
            schedule: 120,
            settings: {
              shop_name: "Shop",
              company: "Company",
              sales_channel_id: "sc_1",
              currency_code: "rub",
              product_url_template: "https://shop.example/p/{handle}",
              weight_unit: "kg",
              dimension_unit: "mm",
            },
          })

          expect(feed).toMatchObject({
            is_active: true,
            schedule: 120,
            settings: {
              shop_name: "Shop",
              company: "Company",
              sales_channel_id: "sc_1",
              currency_code: "rub",
              product_url_template: "https://shop.example/p/{handle}",
              weight_unit: "kg",
              dimension_unit: "mm",
            },
          })
        })

        it.each([
          ["an empty title", { title: " ", file_name: "ok" }],
          [
            "a provider that is not registered",
            { provider_id: "fd_other_default", title: "Bad", file_name: "bad" },
          ],
          [
            "a setting the format does not have",
            { title: "Bad", file_name: "bad", settings: { utm: "x" } },
          ],
          ["a missing file name", { title: "No file" }],
          ["a file name that is not URL-safe", { title: "Bad", file_name: "Bad Name.xml" }],
          [
            "an uppercase currency",
            { title: "Bad", file_name: "bad", settings: { currency_code: "RUB" } },
          ],
          [
            "a URL template without {handle}",
            {
              title: "Bad",
              file_name: "bad",
              settings: { product_url_template: "https://shop.example/products" },
            },
          ],
          [
            "a URL template that is not http(s)",
            {
              title: "Bad",
              file_name: "bad",
              settings: { product_url_template: "ftp://shop.example/{handle}" },
            },
          ],
          [
            "an unknown weight unit",
            { title: "Bad", file_name: "bad", settings: { weight_unit: "lb" } },
          ],
          [
            "an unknown dimension unit",
            { title: "Bad", file_name: "bad", settings: { dimension_unit: "in" } },
          ],
          ["a zero schedule", { title: "Bad", file_name: "bad", schedule: 0 }],
        ])("rejects %s", async (_name, body) => {
          const res = await api.post("/admin/feeds", { provider_id: PROVIDER_ID, ...(body as object) }, {
            headers,
            ...failure,
          })

          expect(res.status).toBe(400)

          const list = await api.get("/admin/feeds", { headers })
          expect(list.data.count).toBe(0)
        })
      })

      describe("GET /admin/feeds/:id", () => {
        it("returns the feed with its settings", async () => {
          const created = await createFeed(api, headers, {
            title: "Readable",
            file_name: "readable",
            settings: { company: "Company" },
          })

          const res = await api.get(`/admin/feeds/${created.id}`, {
            headers,
          })

          expect(res.status).toBe(200)
          expect(res.data.feed).toMatchObject({
            id: created.id,
            title: "Readable",
            settings: { company: "Company" },
          })
        })

        it("returns 404 for an unknown feed", async () => {
          const res = await api.get("/admin/feeds/feed_missing", {
            headers,
            ...failure,
          })

          expect(res.status).toBe(404)
        })
      })

      describe("POST /admin/feeds/:id", () => {
        it("updates the feed", async () => {
          const created = await createFeed(api, headers, {
            title: "Before",
            file_name: "before",
            schedule: 30,
          })

          const res = await api.post(
            `/admin/feeds/${created.id}`,
            {
              title: "After",
              is_active: true,
              schedule: 90,
              settings: { company: "New company", currency_code: "rub" },
            },
            { headers }
          )

          expect(res.status).toBe(200)
          expect(res.data.feed).toMatchObject({
            id: created.id,
            title: "After",
            file_name: "before",
            is_active: true,
            schedule: 90,
            settings: { company: "New company", currency_code: "rub" },
          })

          const stored = await api.get(`/admin/feeds/${created.id}`, {
            headers,
          })
          expect(stored.data.feed.title).toBe("After")
        })

        it("clears a setting that the new settings leave out", async () => {
          const created = await createFeed(api, headers, {
            title: "Cleared",
            file_name: "cleared",
            settings: { company: "Company", currency_code: "rub" },
          })

          await api.post(
            `/admin/feeds/${created.id}`,
            { settings: { currency_code: "usd" } },
            { headers }
          )

          const stored = await api.get(`/admin/feeds/${created.id}`, { headers })
          expect(stored.data.feed.settings.currency_code).toBe("usd")
          expect(stored.data.feed.settings.company ?? null).toBeNull()
        })

        it("rejects invalid settings and keeps the feed as it was", async () => {
          const created = await createFeed(api, headers, {
            title: "Keep me",
            file_name: "keep-me",
            settings: { currency_code: "rub" },
          })

          const res = await api.post(
            `/admin/feeds/${created.id}`,
            { settings: { currency_code: "ruble" } },
            { headers, ...failure }
          )

          expect(res.status).toBe(400)

          const stored = await api.get(`/admin/feeds/${created.id}`, {
            headers,
          })
          expect(stored.data.feed.settings.currency_code).toBe("rub")
        })
      })

      describe("POST /admin/feeds/:id/launch", () => {
        it("answers 400 when the sales channel and the currency are not chosen", async () => {
          const created = await createFeed(api, headers, {
            title: "Incomplete",
            file_name: "incomplete",
          })

          const res = await launchFeed(api, headers, created.id)

          expect(res.status).toBe(400)
          expect(res.data.message).toMatch(/Settings incomplete/)

          const stored = await api.get(`/admin/feeds/${created.id}`, {
            headers,
          })
          expect(stored.data.feed.file_key).toBeNull()
        })

        it("answers 400 when only the currency is missing", async () => {
          const created = await createFeed(api, headers, {
            title: "No currency",
            file_name: "no-currency",
            settings: { sales_channel_id: "sc_1" },
          })

          const res = await launchFeed(api, headers, created.id)

          expect(res.status).toBe(400)
        })

        it("answers 404 for an unknown feed", async () => {
          const res = await launchFeed(api, headers, "feed_missing")

          expect(res.status).toBe(404)
        })

        it("generates a file for a complete feed", async () => {
          const created = await createFeed(api, headers, {
            title: "Complete",
            file_name: "complete",
            settings: { sales_channel_id: "sc_none", currency_code: "rub" },
          })

          const res = await launchFeed(api, headers, created.id)

          expect(res.status).toBe(200)
          expect(res.data.result).toMatchObject({
            id: created.id,
            status: "generated",
            items: 0,
          })
          expect(res.data.feed.file_key).toBe(res.data.result.file_key)
          expect(res.data.feed.last_export_at).toBeTruthy()
          expect(res.data.feed.last_error).toBeNull()
          expect(fileExists(res.data.result.file_key)).toBe(true)
        })
      })

      describe("POST /admin/feeds/:id/delete-file", () => {
        it("deletes the file and keeps the feed", async () => {
          const created = await createFeed(api, headers, {
            title: "File to delete",
            file_name: "file-to-delete",
            settings: { sales_channel_id: "sc_none", currency_code: "rub" },
          })
          const launched = await launchFeed(api, headers, created.id)
          const fileKey = launched.data.result.file_key
          expect(fileExists(fileKey)).toBe(true)

          const res = await api.post(
            `/admin/feeds/${created.id}/delete-file`,
            {},
            { headers }
          )

          expect(res.status).toBe(200)
          expect(res.data.feed).toMatchObject({
            id: created.id,
            file_key: null,
          })
          expect(fileExists(fileKey)).toBe(false)

          const download = await downloadFeed(api, created.id, "file-to-delete")
          expect(download.status).toBe(404)

          const stored = await api.get(`/admin/feeds/${created.id}`, {
            headers,
          })
          expect(stored.status).toBe(200)
        })

        it("is harmless for a feed without a file", async () => {
          const created = await createFeed(api, headers, {
            title: "No file",
            file_name: "no-file",
          })

          const res = await api.post(
            `/admin/feeds/${created.id}/delete-file`,
            {},
            { headers }
          )

          expect(res.status).toBe(200)
          expect(res.data.feed.file_key).toBeNull()
        })
      })

      describe("DELETE /admin/feeds/:id", () => {
        it("deletes the feed and its file", async () => {
          const created = await createFeed(api, headers, {
            title: "To delete",
            file_name: "to-delete",
            settings: { sales_channel_id: "sc_none", currency_code: "rub" },
          })
          const launched = await launchFeed(api, headers, created.id)
          const fileKey = launched.data.result.file_key
          expect(fileExists(fileKey)).toBe(true)

          const res = await api.delete(`/admin/feeds/${created.id}`, {
            headers,
          })

          expect(res.status).toBe(200)
          expect(res.data).toEqual({
            id: created.id,
            object: "feed",
            deleted: true,
          })
          expect(fileExists(fileKey)).toBe(false)

          const stored = await api.get(`/admin/feeds/${created.id}`, {
            headers,
            ...failure,
          })
          expect(stored.status).toBe(404)

          const list = await api.get("/admin/feeds", { headers })
          expect(list.data.count).toBe(0)
        })
      })
    })
  },
})
