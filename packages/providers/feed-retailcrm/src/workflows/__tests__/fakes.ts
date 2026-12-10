import { Writable } from "stream"

import { asValue } from "@medusajs/framework/awilix"
import {
  ContainerRegistrationKeys,
  createMedusaContainer,
  Modules,
} from "@medusajs/framework/utils"
import { XMLParser } from "fast-xml-parser"

import { RETAILCRM_FEED_MODULE } from "../../modules/retailcrm-feed"
import type { RetailcrmFeedDTO } from "../../types/feed"

export function makeFeed(overrides: Partial<RetailcrmFeedDTO> = {}): RetailcrmFeedDTO {
  return {
    id: "rcfeed_1",
    title: "Main feed",
    file_name: "main",
    file_key: null,
    is_active: true,
    schedule: 30,
    settings: {
      shop_name: "Gorgo Store",
      company: "Gorgo LLC",
      sales_channel_id: "sc_main",
      currency_code: "rub",
      weight_unit: "g",
      dimension_unit: "cm",
    },
    last_export_at: null,
    last_error: null,
    last_error_at: null,
    created_at: new Date("2026-01-01T00:00:00.000Z"),
    updated_at: new Date("2026-01-01T00:00:00.000Z"),
    deleted_at: null,
    ...overrides,
  }
}

const matches = (record: Record<string, unknown>, filters: Record<string, unknown>) =>
  Object.entries(filters).every(([key, value]) =>
    Array.isArray(value) ? value.includes(record[key]) : record[key] === value
  )

export function makeFeedService(initial: RetailcrmFeedDTO[] = []) {
  const feeds = new Map(initial.map((feed) => [feed.id, { ...feed }]))
  let sequence = 0

  return {
    feeds,
    listRetailcrmFeeds: jest.fn(async (filters: Record<string, unknown> = {}) =>
      [...feeds.values()]
        .filter((feed) => !feed.deleted_at && matches(feed, filters))
        .map((feed) => ({ ...feed }))
    ),
    createRetailcrmFeeds: jest.fn(async (data: Partial<RetailcrmFeedDTO>[]) =>
      data.map((input) => {
        sequence += 1
        const feed = makeFeed({
          id: `rcfeed_new_${sequence}`,
          is_active: false,
          settings: null,
          ...input,
        })
        feeds.set(feed.id, feed)
        return { ...feed }
      })
    ),
    updateRetailcrmFeeds: jest.fn(
      async (data: (Partial<RetailcrmFeedDTO> & { id: string })[]) =>
        data.map(({ id, ...changes }) => {
          const current = feeds.get(id)
          if (!current || current.deleted_at) {
            throw new Error(`RetailcrmFeed with id: ${id} was not found`)
          }
          const feed = { ...current, ...changes }
          feeds.set(id, feed)
          return { ...feed }
        })
    ),
    softDeleteRetailcrmFeeds: jest.fn(async (ids: string[]) => {
      ids.forEach((id) => {
        const feed = feeds.get(id)
        if (feed) {
          feed.deleted_at = new Date()
        }
      })
    }),
    restoreRetailcrmFeeds: jest.fn(async (ids: string[]) => {
      ids.forEach((id) => {
        const feed = feeds.get(id)
        if (feed) {
          feed.deleted_at = null
        }
      })
    }),
    deleteRetailcrmFeeds: jest.fn(async (ids: string[]) => {
      ids.forEach((id) => feeds.delete(id))
    }),
  }
}

export type StoredFile = {
  key: string
  filename: string
  mimeType: string
  access: string
  content: string
}

export function makeFileService({ failUploadAfter }: { failUploadAfter?: number } = {}) {
  const files = new Map<string, StoredFile>()
  const partial = new Map<string, string>()
  let clock = 1700000000000

  const service = {
    files,
    partial,
    getUploadStream: jest.fn(
      async (input: { filename: string; mimeType: string; access: string }) => {
        clock += 1
        const key = `${clock}-${input.filename}`
        const chunks: string[] = []
        let writes = 0
        let resolve!: (value: { url: string; key: string }) => void
        let reject!: (error: Error) => void
        const promise = new Promise<{ url: string; key: string }>((res, rej) => {
          resolve = res
          reject = rej
        })
        const writeStream = new Writable({
          write(chunk, _encoding, callback) {
            writes += 1
            if (failUploadAfter !== undefined && writes > failUploadAfter) {
              callback(new Error("upload failed"))
              return
            }
            chunks.push(chunk.toString())
            partial.set(key, chunks.join(""))
            callback()
          },
        })
        writeStream.on("finish", () => {
          files.set(key, { key, content: chunks.join(""), ...input })
          partial.delete(key)
          resolve({ url: `http://localhost:9000/static/${key}`, key })
        })
        writeStream.on("error", reject)
        return { writeStream, promise, url: `http://localhost:9000/static/${key}`, fileKey: key }
      }
    ),
    deleteFiles: jest.fn(async (ids: string[] | string) => {
      ;(Array.isArray(ids) ? ids : [ids]).forEach((id) => {
        files.delete(id)
        partial.delete(id)
      })
    }),
  }
  return service
}

export function makeLocking() {
  const held = new Set<string>()
  return {
    held,
    execute: jest.fn(
      async <T>(keys: string | string[], job: () => Promise<T>) => {
        const list = Array.isArray(keys) ? keys : [keys]
        if (list.some((key) => held.has(key))) {
          throw new Error("Timed-out acquiring lock.")
        }
        list.forEach((key) => held.add(key))
        try {
          return await job()
        } finally {
          list.forEach((key) => held.delete(key))
        }
      }
    ),
  }
}

export type FakeVariant = {
  id: string
  title?: string
  sku?: string | null
  manage_inventory?: boolean
  prices?: Record<string, number>
  stock?: number | null
  options?: { value: string; option: { id: string; title: string } }[]
  weight?: number | null
}

export type FakeProduct = {
  id: string
  title: string
  handle?: string
  status?: string
  sales_channels?: string[]
  category_ids?: string[]
  thumbnail?: string | null
  options?: { id: string; title: string }[]
  variants: FakeVariant[]
}

export type FakeCatalog = {
  categories?: { id: string; name: string; parent_category_id?: string | null }[]
  products?: FakeProduct[]
  /** Stock location ids of each sales channel. */
  locations?: Record<string, string[]>
}

export function makeQuery(catalog: FakeCatalog = {}) {
  const categories = catalog.categories ?? []
  const products = catalog.products ?? []
  const locations = catalog.locations ?? { sc_main: ["sloc_main"] }
  const variants = products.flatMap((product) => product.variants)

  const page = <T>(rows: T[], pagination?: { skip?: number; take?: number }) => {
    const skip = pagination?.skip ?? 0
    const take = pagination?.take ?? rows.length
    return rows.slice(skip, skip + take)
  }

  const graph = jest.fn(async (config: Record<string, any>) => {
    const filters = config.filters ?? {}
    switch (config.entity) {
      case "product_category":
        return {
          data: page(
            [...categories].sort((a, b) => a.id.localeCompare(b.id)),
            config.pagination
          ),
        }
      case "product_sales_channel": {
        const links = products
          .filter((p) => (p.sales_channels ?? ["sc_main"]).includes(filters.sales_channel_id))
          .map((p) => ({ product_id: p.id }))
          .sort((a, b) => a.product_id.localeCompare(b.product_id))
        return { data: page(links, config.pagination) }
      }
      case "product":
        return {
          data: products
            .filter((p) => filters.id.includes(p.id))
            .map((p) => ({
              id: p.id,
              title: p.title,
              handle: p.handle ?? p.id,
              status: p.status ?? "published",
              thumbnail: p.thumbnail ?? null,
              images: [],
              categories: (p.category_ids ?? []).map((id) => ({ id })),
              options: p.options ?? [],
              variants: p.variants.map((v, rank) => ({
                id: v.id,
                title: v.title ?? v.id,
                sku: v.sku ?? null,
                manage_inventory: v.manage_inventory ?? true,
                weight: v.weight ?? null,
                variant_rank: rank,
                options: v.options ?? [],
              })),
            })),
        }
      case "variant": {
        const currency = config.context?.calculated_price?.currency_code
        return {
          data: variants
            .filter((v) => filters.id.includes(v.id))
            .map((v) => ({
              id: v.id,
              calculated_price:
                v.prices?.[currency] === undefined
                  ? null
                  : { calculated_amount: v.prices[currency] },
            })),
        }
      }
      case "product_variant_inventory_items":
        return {
          data: variants
            .filter((v) => filters.variant_id.includes(v.id) && v.stock !== null && v.stock !== undefined)
            .map((v) => ({
              variant_id: v.id,
              required_quantity: 1,
              inventory: {
                location_levels: [{ location_id: "sloc_main", available_quantity: v.stock }],
              },
            })),
        }
      case "sales_channel_locations":
        return {
          data: (locations[filters.sales_channel_id] ?? []).map((id) => ({
            stock_location_id: id,
          })),
        }
      default:
        throw new Error(`Unexpected entity ${config.entity}`)
    }
  })

  return { graph }
}

export function makeLogger() {
  return { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }
}

export function makeContainer({
  feeds = [],
  catalog = {},
  failUploadAfter,
}: {
  feeds?: RetailcrmFeedDTO[]
  catalog?: FakeCatalog
  failUploadAfter?: number
} = {}) {
  const feedService = makeFeedService(feeds)
  const fileService = makeFileService({ failUploadAfter })
  const locking = makeLocking()
  const query = makeQuery(catalog)
  const logger = makeLogger()

  const container = createMedusaContainer()
  container.register({
    [RETAILCRM_FEED_MODULE]: asValue(feedService),
    [Modules.FILE]: asValue(fileService),
    [Modules.LOCKING]: asValue(locking),
    [ContainerRegistrationKeys.QUERY]: asValue(query),
    [ContainerRegistrationKeys.LOGGER]: asValue(logger),
  })

  return { container, feedService, fileService, locking, query, logger }
}

export function parseFeed(xml: string) {
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    parseTagValue: false,
    parseAttributeValue: false,
    isArray: (name) => ["category", "offer", "categoryId", "picture", "param"].includes(name),
  }).parse(xml).yml_catalog
}

export function onlyFile(fileService: ReturnType<typeof makeFileService>) {
  const files = [...fileService.files.values()]
  if (files.length !== 1) {
    throw new Error(`Expected one stored file, found ${files.length}`)
  }
  return files[0]
}

/** Products p001..pNNN with one variant each, priced in rub. */
export function manyProducts(count: number, extra: Partial<FakeProduct> = {}): FakeProduct[] {
  return Array.from({ length: count }, (_, i) => {
    const n = String(i + 1).padStart(3, "0")
    return {
      id: `prod_${n}`,
      title: `Product ${n}`,
      variants: [{ id: `variant_${n}`, prices: { rub: 100 + i }, stock: 5 }],
      ...extra,
    }
  })
}
