import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { createAdminHeaders } from "../helpers/admin"
import {
  BASE_PRICE,
  LONG_TITLE,
  PRODUCT_URL_TEMPLATE,
  SALE_PRICE,
  STOCK,
  seedCatalog,
  type SeededCatalog,
} from "../helpers/catalog"
import {
  createFeed,
  downloadFeed,
  feedSettings,
  fileExists,
  launchFeed,
  removeUploads,
} from "../helpers/feed"
import {
  paramOf,
  parseIcml,
  type ParsedIcml,
  type ParsedOffer,
} from "../helpers/xml"

jest.setTimeout(300 * 1000)

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    describe("generation of a RetailCRM feed", () => {
      let headers: Record<string, string>
      let catalog: SeededCatalog
      let feed: Record<string, any>
      let pageSizes: number[]
      let launched: any
      let download: any
      let icml: ParsedIcml
      let offerByVariant: Map<string, ParsedOffer>

      // The catalog is built once: the runner snapshots the database after this
      // hook and restores it before each test. The feed is generated once too,
      // and the tests read the file.
      beforeAll(async () => {
        const container = getContainer()
        headers = await createAdminHeaders(container)
        catalog = await seedCatalog(container)

        feed = await createFeed(api, headers, {
          title: "Catalog feed",
          file_name: "catalog",
          settings: feedSettings(catalog.salesChannelId),
        })
        pageSizes = (globalThis as any).feedPageSizes = []
        launched = await launchFeed(api, headers, feed.id)
        delete (globalThis as any).feedPageSizes
        download = await downloadFeed(api, feed.id, "catalog")
        icml = parseIcml(download.data)
        offerByVariant = new Map(icml.offers.map((offer) => [offer["@_id"], offer]))
      })

      afterAll(removeUploads)

      const offerOf = (variantId: string) => {
        const offer = offerByVariant.get(variantId)
        expect(offer).toBeDefined()
        return offer as ParsedOffer
      }

      it("generates the feed and stores the file", () => {
        expect(launched.status).toBe(200)
        expect(launched.data.result).toMatchObject({
          id: feed.id,
          status: "generated",
          products: catalog.channelProductCount,
          items: catalog.channelVariantCount,
          skipped: 0,
        })
        expect(launched.data.feed.file_key).toBe(
          launched.data.result.file_key
        )
        expect(launched.data.feed.last_export_at).toBeTruthy()
        expect(launched.data.feed.last_error).toBeNull()
        expect(fileExists(launched.data.result.file_key)).toBe(true)
      })

      it("reads the catalog 100 products at a time", () => {
        expect(pageSizes).toEqual([100, catalog.channelProductCount - 100])
      })

      it("serves the file by the public link as UTF-8 XML", () => {
        expect(download.status).toBe(200)
        expect(download.headers["content-type"]).toBe(
          "application/xml; charset=utf-8"
        )
        expect(download.headers["content-disposition"]).toBe(
          'inline; filename="catalog.xml"'
        )
        expect(download.data.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(
          true
        )
      })

      it("writes the shop block", () => {
        expect(icml.name).toBe("Test shop")
        expect(icml.company).toBe("Test company")
        expect(icml.date).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
      })

      it("pages the sales channel by product_id and keeps the product at the page boundary whole", async () => {
        const query = getContainer().resolve(ContainerRegistrationKeys.QUERY)
        const { data: links } = await query.graph({
          entity: "product_sales_channel",
          fields: ["product_id"],
          filters: { sales_channel_id: catalog.salesChannelId },
          pagination: { skip: 0, take: 100, order: { product_id: "ASC" } },
        })
        const { data: rest } = await query.graph({
          entity: "product_sales_channel",
          fields: ["product_id"],
          filters: { sales_channel_id: catalog.salesChannelId },
          pagination: { skip: 100, take: 100, order: { product_id: "ASC" } },
        })

        // Query honours the order and the paging on the link entity.
        const first = links.map((link: any) => link.product_id)
        const second = rest.map((link: any) => link.product_id)
        expect(first).toHaveLength(100)
        expect(second).toHaveLength(catalog.channelProductCount - 100)
        expect(new Set([...first, ...second]).size).toBe(catalog.channelProductCount)
        expect(first).toEqual([...first].sort((a, b) => (a < b ? -1 : 1)))
        expect(first[first.length - 1] < second[0]).toBe(true)

        // The three-variant product is the last product of the first page, so a
        // paging by variant would cut it. All its variants are in the file once.
        expect(first[99]).toBe(catalog.multi.id)

        const multiOffers = icml.offers.filter(
          (offer) => offer["@_productId"] === catalog.multi.id
        )
        expect(multiOffers.map((offer) => offer["@_id"]).sort()).toEqual(
          [...catalog.multi.variantIds].sort()
        )
        expect(multiOffers.map((offer) => offer.name)).toEqual(
          expect.arrayContaining([
            "Футболка трёх размеров S",
            "Футболка трёх размеров M",
            "Футболка трёх размеров L",
          ])
        )
      })

      it("writes every variant of the channel exactly once and nothing from another channel", () => {
        const ids = icml.offers.map((offer) => offer["@_id"])

        expect(ids).toHaveLength(catalog.channelVariantCount)
        expect(new Set(ids).size).toBe(ids.length)
        expect(
          icml.offers.some(
            (offer) => offer["@_productId"] === catalog.otherChannel.id
          )
        ).toBe(false)
        expect(offerByVariant.has(catalog.otherChannel.variantId)).toBe(false)
      })

      it("marks an unpublished product with productActivity N and leaves the others as they are", () => {
        expect(offerOf(catalog.hidden.variantId).productActivity).toBe("N")

        const others = icml.offers.filter(
          (offer) => offer["@_productId"] !== catalog.hidden.id
        )
        expect(others.every((offer) => offer.productActivity === undefined)).toBe(
          true
        )
      })

      it("cuts a 300-character title to 255", () => {
        const offer = offerOf(catalog.longTitle.variantId)

        expect(LONG_TITLE).toHaveLength(300)
        expect(offer.name).toBe("Ж".repeat(255))
        expect(offer.productName).toBe("Ж".repeat(255))
      })

      it("gives the option Цвет the code color", () => {
        const param = paramOf(offerOf(catalog.color.variantId), "color")

        expect(param).toBeDefined()
        expect(param!["@_name"]).toBe("Цвет")
        expect(param!["#text"]).toBe("Красный")
      })

      it("turns a Cyrillic option title into a Latin code", () => {
        const offer = offerOf(catalog.cyrillic.variantId)
        const param = paramOf(offer, "material")

        expect(param).toBeDefined()
        expect(param!["@_name"]).toBe("Материал")
        expect(param!["#text"]).toBe("Кожа")
        expect(
          (offer.param ?? []).every((item) => /^[A-Za-z0-9_]+$/.test(item["@_code"]))
        ).toBe(true)
      })

      it("takes the sku as article and as xmlId", () => {
        const offer = offerOf(catalog.cyrillic.variantId)

        expect(offer.xmlId).toBe("SKU-BAG")
        expect(paramOf(offer, "article")!["#text"]).toBe("SKU-BAG")
      })

      it("takes the price from the price list for the variant it covers", () => {
        expect(Number(offerOf(catalog.priced.variantId).price)).toBe(SALE_PRICE)
        expect(Number(offerOf(catalog.color.variantId).price)).toBe(BASE_PRICE)
        expect(Number(offerOf(catalog.multi.variantIds[0]).price)).toBe(BASE_PRICE)
      })

      it("writes the quantity from the stock of the channel, and none for a variant without inventory management", () => {
        expect(offerOf(catalog.priced.variantId)["@_quantity"]).toBe(String(STOCK))
        expect(offerOf(catalog.multi.variantIds[1])["@_quantity"]).toBe(
          String(STOCK)
        )

        const offer = offerOf(catalog.noInventory.variantId)
        expect(offer["@_quantity"]).toBeUndefined()
        expect(offer.name).toBe("Электронная книга")
      })

      it("writes the category tree with parentId and the categories of an offer", () => {
        const byId = new Map(icml.categories.map((c) => [c["@_id"], c]))

        expect(icml.categories).toHaveLength(2)
        expect(byId.get(catalog.parentCategoryId)).toMatchObject({
          "#text": "Одежда",
        })
        expect(byId.get(catalog.parentCategoryId)!["@_parentId"]).toBeUndefined()
        expect(byId.get(catalog.childCategoryId)).toMatchObject({
          "#text": "Футболки",
          "@_parentId": catalog.parentCategoryId,
        })

        // A parent is written before its child.
        expect(icml.categories[0]["@_id"]).toBe(catalog.parentCategoryId)

        expect(offerOf(catalog.priced.variantId).categoryId).toEqual([
          catalog.childCategoryId,
        ])
      })

      it("writes the url from the template and the pictures", () => {
        expect(offerOf(catalog.multi.variantIds[0]).url).toBe(
          PRODUCT_URL_TEMPLATE.replace("{handle}", "tshirt-sizes")
        )
        expect(offerOf(catalog.priced.variantId).picture).toEqual([
          "https://cdn.example.com/p000.jpg",
        ])
      })

      it("applies the project hook: vendor and vatRate on every offer", () => {
        expect(icml.offers.length).toBeGreaterThan(0)
        for (const offer of icml.offers) {
          expect(offer.vendor).toBe("Gorgo Test Vendor")
          expect(offer.vatRate).toBe("20")
        }
      })
    })
  },
})
