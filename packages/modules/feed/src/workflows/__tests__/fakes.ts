import { Writable } from "stream"

import { asValue } from "@medusajs/framework/awilix"
import {
  ContainerRegistrationKeys,
  createMedusaContainer,
  Modules,
} from "@medusajs/framework/utils"
import { FEED_MODULE } from "../../modules/feed"
import FeedModuleService from "../../modules/feed/service"
import {
  feedProviderKey,
  linkedIntegrationKey,
  type FeedRegistration,
} from "../../modules/feed/utils"
import type { CatalogPage, CatalogSelection } from "../../types/catalog"
import type { FeedDTO } from "../../types/feed"
import {
  AbstractFeedProvider,
  type FeedContext,
  type FeedDescriptor,
  type FeedWriter,
} from "../../types/provider"

export type TestItem = {
  id: string
  product_id: string
  price?: number
  quantity?: number | null
}

type TestSettings = { shop_name?: string; sales_channel_id: string; currency_code?: string }

/** A format that is not XML: a header line, a line per variant and a closing line. */
export class TestFeedProvider extends AbstractFeedProvider<TestSettings, TestItem> {
  static identifier = "test-feed"

  get descriptor(): FeedDescriptor {
    return {
      displayName: "test.name",
      file: { extension: "jsonl", mimeType: "application/x-ndjson" },
      options: {
        shop_name: { type: "string", label: "test.shopName", maxLength: 20 },
        sales_channel_id: {
          type: "entity",
          entity: "sales_channel",
          required: true,
          label: "test.channel",
        },
        currency_code: { type: "entity", entity: "currency", label: "test.currency" },
      },
      sections: [
        { id: "main", title: "test.main", options: ["shop_name", "sales_channel_id", "currency_code"] },
      ],
    }
  }

  getSelection({ sales_channel_id, currency_code }: TestSettings): CatalogSelection {
    return { sales_channel_id, currency_code, with_availability: true }
  }

  buildItems({ products, prices, availability }: CatalogPage): TestItem[] {
    return products.flatMap((product) =>
      (product.variants ?? []).map((variant) => ({
        id: variant.id,
        product_id: product.id,
        price: prices.get(variant.id),
        quantity: availability.get(variant.id),
      }))
    )
  }

  createWriter(out: Writable, ctx: FeedContext<TestSettings>): FeedWriter<TestItem> {
    const line = (value: unknown) =>
      new Promise<void>((resolve, reject) =>
        out.write(`${JSON.stringify(value)}\n`, (error) => (error ? reject(error) : resolve()))
      )
    return {
      start: ({ categories, date }) =>
        line({ shop: ctx.settings.shop_name ?? ctx.feed.title, categories, date }),
      writeItems: async (items) => {
        const valid = items.filter((item) => item.price !== -1)
        for (const item of valid) {
          await line(item)
        }
        return { written: valid.length, skipped: items.length - valid.length }
      },
      end: async () => {
        await line({ end: true })
        await new Promise<void>((resolve, reject) =>
          out.end((error?: Error | null) => (error ? reject(error) : resolve()))
        )
      },
    }
  }

  validateItems(items: unknown[]): TestItem[] {
    const bad = items.findIndex((item) => typeof (item as TestItem)?.id !== "string")
    if (bad !== -1) {
      throw new Error(`items[${bad}] has no id`)
    }
    return items as TestItem[]
  }
}

/** A format that exports categories and reads neither prices nor stock. */
export class CategoryFeedProvider extends TestFeedProvider {
  static identifier = "category-feed"

  getSelection(): CatalogSelection {
    return { category_ids: ["pcat_shirts", "pcat_tees"], status: ["published"] }
  }
}

export const makeRegistration = (
  options: { id?: string; integration?: string; klass?: typeof TestFeedProvider } = {}
): FeedRegistration => {
  const { id, integration, klass = TestFeedProvider } = options
  return {
    provider_id: feedProviderKey(klass.identifier, id),
    identifier: klass.identifier,
    instance_id: id ?? "default",
    integration_id: integration ? linkedIntegrationKey(klass.identifier, integration) : null,
    integration_instance_id: integration ?? null,
    provider: new klass({ logger: makeLogger() as any }),
  }
}

export function makeFeed(overrides: Partial<FeedDTO> = {}): FeedDTO {
  return {
    id: "feed_1",
    provider_id: "fd_test-feed_default",
    integration_id: null,
    metadata: null,
    title: "Main feed",
    file_name: "main",
    file_key: null,
    is_active: true,
    schedule: 30,
    settings: {
      shop_name: "Gorgo Store",
      sales_channel_id: "sc_main",
      currency_code: "rub",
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

export function makeFeedService(
  initial: FeedDTO[] = [],
  registrations: FeedRegistration[] = [makeRegistration()]
) {
  const feeds = new Map(initial.map((feed) => [feed.id, { ...feed }]))
  const registrations_ = new Map(registrations.map((r) => [r.provider_id, r]))
  let sequence = 0

  return {
    feeds,
    registrations_,
    listFeedRegistrations: FeedModuleService.prototype.listFeedRegistrations,
    getFeedRegistration: FeedModuleService.prototype.getFeedRegistration,
    findFeedRegistration: FeedModuleService.prototype.findFeedRegistration,
    listFeeds: jest.fn(async (filters: Record<string, unknown> = {}) =>
      [...feeds.values()]
        .filter((feed) => !feed.deleted_at && matches(feed, filters))
        .map((feed) => ({ ...feed }))
    ),
    createFeeds: jest.fn(async (data: Partial<FeedDTO>[]) =>
      data.map((input) => {
        sequence += 1
        const feed = makeFeed({
          id: `feed_new_${sequence}`,
          title: null,
          file_name: null,
          is_active: false,
          settings: null,
          ...input,
        })
        const twin =
          feed.integration_id &&
          [...feeds.values()].some(
            (other) => !other.deleted_at && other.integration_id === feed.integration_id
          )
        if (twin) {
          throw new Error("Feed with integration_id already exists.")
        }
        feeds.set(feed.id, feed)
        return { ...feed }
      })
    ),
    updateFeeds: jest.fn(
      async (data: (Partial<FeedDTO> & { id: string })[]) =>
        data.map(({ id, ...changes }) => {
          const current = feeds.get(id)
          if (!current || current.deleted_at) {
            throw new Error(`Feed with id: ${id} was not found`)
          }
          const feed = { ...current, ...changes }
          // Medusa merges a JSON column with the stored value instead of replacing it.
          if (current.settings && changes.settings) {
            feed.settings = { ...current.settings, ...changes.settings }
          }
          feeds.set(id, feed)
          return { ...feed }
        })
    ),
    softDeleteFeeds: jest.fn(async (ids: string[]) => {
      ids.forEach((id) => {
        const feed = feeds.get(id)
        if (feed) {
          feed.deleted_at = new Date()
        }
      })
    }),
    restoreFeeds: jest.fn(async (ids: string[]) => {
      ids.forEach((id) => {
        const feed = feeds.get(id)
        if (feed) {
          feed.deleted_at = null
        }
      })
    }),
    deleteFeeds: jest.fn(async (ids: string[]) => {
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
  const isAfter = (id: string, filter?: { $gt?: string }) => !filter?.$gt || id > filter.$gt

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
          .filter((p) => isAfter(p.id, filters.product_id))
          .map((p) => ({ product_id: p.id }))
          .sort((a, b) => a.product_id.localeCompare(b.product_id))
        return { data: page(links, config.pagination) }
      }
      case "product":
        if (!Array.isArray(filters.id)) {
          const wanted = products
            .filter((p) => isAfter(p.id, filters.id))
            .filter((p) => !filters.status || filters.status.includes(p.status ?? "published"))
            .filter((p) => p.category_ids?.some((id) => filters.categories.id.includes(id)))
            .sort((a, b) => a.id.localeCompare(b.id))
          return { data: page(wanted, config.pagination) }
        }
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

export type FakeIntegration = {
  is_enabled?: boolean
  /** An integration that lacks a required value resolves to `null`, as a disabled one. */
  is_complete?: boolean
  options?: Record<string, unknown>
}

/**
 * The three methods of the Integration Module's service the feed module calls.
 * `registered` are the keys from the config, `stored` the saved settings.
 */
export function makeIntegrationService(stored: Record<string, FakeIntegration | null>) {
  const service = {
    stored,
    hasProviderId: jest.fn((key: string) => key in stored),
    findByProviderId: jest.fn(async (key: string) => stored[key] ?? undefined),
    getResolvedOptions: jest.fn(async (identifier: string, instance?: string | null) => {
      const key = `int_${identifier}_${instance ?? "default"}`
      if (!(key in stored)) {
        throw new Error(`No integration provider registered for "${key}".`)
      }
      const { is_enabled = true, is_complete = true, options = {} } = stored[key] ?? {
        is_enabled: false,
      }
      return is_enabled && is_complete ? { options, meta: { provider_id: key } } : null
    }),
  }
  return service
}

export function makeContainer({
  feeds = [],
  registrations,
  integrations,
  catalog = {},
  failUploadAfter,
}: {
  feeds?: FeedDTO[]
  registrations?: FeedRegistration[]
  /** Without it the Integration Module is not installed. */
  integrations?: Record<string, FakeIntegration | null>
  catalog?: FakeCatalog
  failUploadAfter?: number
} = {}) {
  const feedService = makeFeedService(feeds, registrations)
  const integrationService = makeIntegrationService(integrations ?? {})
  const fileService = makeFileService({ failUploadAfter })
  const locking = makeLocking()
  const query = makeQuery(catalog)
  const logger = makeLogger()

  const container = createMedusaContainer()
  container.register({
    [FEED_MODULE]: asValue(feedService),
    ...(integrations && { integration: asValue(integrationService) }),
    [Modules.FILE]: asValue(fileService),
    [Modules.LOCKING]: asValue(locking),
    [ContainerRegistrationKeys.QUERY]: asValue(query),
    [ContainerRegistrationKeys.LOGGER]: asValue(logger),
  })

  return { container, feedService, integrationService, fileService, locking, query, logger }
}

/** The header, the items and whether the file was closed. */
export function parseFeed(content: string) {
  const [header, ...lines] = content.trim().split("\n").map((line) => JSON.parse(line))
  const closed = lines.at(-1)?.end === true
  return { header, items: (closed ? lines.slice(0, -1) : lines) as TestItem[], closed }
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
