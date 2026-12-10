import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  StepResponse,
  createWorkflow,
  WorkflowResponse,
  transform,
  WorkflowData
} from '@medusajs/framework/workflows-sdk'
import { FEED_MODULE } from '../modules/feed'
import FeedModuleService from '../modules/feed/service'
import { updateFeedsWorkflow } from "./update-feeds"
import { deleteFeedFilesWorkflow } from "./delete-feed-files"
import { Category } from "../types/settings"
import yml from "yandex-market-language"
import { gzip } from "zlib"
import { promisify } from "util"
import { getFeedLogger } from "../lib/journal-events"
import { feedCurrency, productPrices } from "../lib/offer-prices"

/** How many product ids an event about products without a price lists. */
const LISTED_PRODUCTS = 20

export type GetFeedsStepInput = string[]

export const getFeedsStep = createStep(
  'get-feeds-step',
  async (ids: GetFeedsStepInput, { container }) => {
    const service = container.resolve<FeedModuleService>(FEED_MODULE)
    let feeds // TODO: create feedDTO types
    if(ids.length > 0){
      feeds = await service.listFeeds({ id: ids })
      const found = new Set(feeds.map((feed) => feed.id))
      const missing = ids.filter((id) => !found.has(id))
      if (missing.length) {
        const log = getFeedLogger(container)
        for (const id of missing) {
          void log.event("feed.not_found", { feed_id: id }, { level: "warn", message: `Feed ${id} was requested but does not exist` })
        }
      }
    } else {
      const now = new Date();
      feeds = await service.listFeeds({ is_active: true })
      feeds = feeds.filter(feed => {
        if(!feed.last_export_at) return true
        const diffMs = now.getTime() - feed.last_export_at.getTime()
        return diffMs >= feed.schedule * 1000 * 60
      })
    }
    return new StepResponse(feeds)
  }
)

export type GenerateFeedFilesStepInput = {
  id: string
  title: string | null
  file_name: string | null
  file_path: string | null
  last_export_at: Date | null
  is_active: boolean
  schedule: number
  settings: Record<string, unknown> | null
  created_at: Date
  updated_at: Date
  deleted_at: Date | null
}[]

type CategorySetting = {
  id: string
  parentId?: string
  value: string
}

export const GenerateFeedFilesStep = createStep(
  'generate-feed-files-step',
  async (feeds: GenerateFeedFilesStepInput, { container }) => {
    const fileModuleService = container.resolve(Modules.FILE)
    const productModuleService = container.resolve("product")
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { currency, store: storeCurrencies } = await feedCurrency(query)

    const generatedFeeds = await Promise.all(feeds.map(async (feed) => {
      const categoryIds = (feed.settings?.categories as Category[] ?? []).map(c => c.id)
      // A writer per feed: feeds are generated in parallel, and a writer holds one run at a time.
      const log = getFeedLogger(container).with({ feed_id: feed.id })
      await log.startRun(
        "feed.export",
        { feed_title: feed.title ?? undefined, file_name: feed.file_name ?? undefined, categories: categoryIds.length },
        { message: `Generating feed ${feed.id} from ${categoryIds.length} categories` }
      )
      try {
        const categoryNames = new Map((feed.settings?.categories as Category[] ?? []).map(c => [c.id, c.value]))
        const categoryProductsMap = new Map()
        for (const categoryId of categoryIds) {
          const products = await productModuleService.listProducts({
            status: "published",
            categories: {
              id: { $in: [categoryId] }
            },
          })
          categoryProductsMap.set(categoryId, products)
          log.stdout.debug(`GenerateFeedFilesStep feed ${feed.id}: category ${categoryId} has ${products.length} published products`)
          if (products.length === 0) {
            void log.event(
              "feed.category_empty",
              { category_id: categoryId, category_name: categoryNames.get(categoryId) },
              { level: "warn", message: `Feed ${feed.id}: category ${categoryId} has no published products` }
            )
          }
        }

        // A product in several selected categories becomes an offer per category, all with its id.
        const productCategories = new Map<string, string[]>()
        for (const [categoryId, products] of categoryProductsMap.entries()) {
          for (const product of products) {
            productCategories.set(product.id, [...(productCategories.get(product.id) ?? []), categoryId])
          }
        }
        for (const [productId, inCategories] of productCategories) {
          if (inCategories.length > 1) {
            void log.event(
              "feed.offer_duplicated",
              { product_id: productId, category_ids: inCategories },
              { level: "warn", message: `Feed ${feed.id}: product ${productId} written ${inCategories.length} times, once per category` }
            )
          }
        }

        // Prices in one currency: Yandex rejects an offer without a price, so a product without one
        // stays out of the feed. When the store sells in no currency a feed accepts, the offers go
        // without prices, as they did before prices were written.
        if (!currency) {
          void log.event(
            "feed.currency_unsupported",
            { currencies: storeCurrencies },
            { level: "warn", message: `Feed ${feed.id}: the store has no currency a YML feed accepts, offers have no prices` }
          )
        }
        const prices = currency ? await productPrices(query, [...productCategories.keys()], currency) : null
        const unpriced = prices ? [...productCategories.keys()].filter((id) => !prices.has(id)) : []
        if (unpriced.length) {
          void log.event(
            "feed.offers_without_price",
            { currency: currency!, products: unpriced.length, product_ids: unpriced.slice(0, LISTED_PRODUCTS) },
            { level: "warn", message: `Feed ${feed.id}: ${unpriced.length} products have no ${currency} price and were left out` }
          )
        }

        const offers: any[] = []

        for (const [categoryId, products] of categoryProductsMap.entries()) {
          for (const product of products) {
            if (prices && !prices.has(product.id)) continue
            const offer: Record<string, any> = {
              id: product.id,
              name: product.title,
              categoryId: categoryId,
            }
            if (prices) {
              offer.price = prices.get(product.id)
              offer.currencyId = currency
            }
            if (product.thumbnail) {
              offer.picture = [product.thumbnail]
            }
            if (product.description) {
              offer.description = product.description
            }
            const weight = parseFloat(product.weight)
            if (!isNaN(weight)) {
              offer.weight = weight
            }
            if (product.length && product.width && product.height) {
              offer.dimensions = [product.length, product.width, product.height]
            }
            if (product.metadata?.barcode && Array.isArray(product.metadata.barcode)) {
              offer.barcode = product.metadata.barcode
            }
            if (product.metadata?.param && Array.isArray(product.metadata.param)) {
              offer.param = product.metadata.param
            }
            if (product.origin_country) {
              offer.country_of_origin = product.origin_country
            }
            if (product.metadata?.manufacturer_warranty === true) {
              offer.manufacturer_warranty = true
            }
            offers.push(offer)
          }
        }

        const YmlObject = {
          name: feed.settings?.name || "-",
          company: feed.settings?.company || "-",
          url: feed.settings?.url || "-",
          platform: feed.settings?.platform || "-",
          ...(currency ? { currencies: [{ id: currency, rate: 1 }] } : {}),
          categories: feed.settings?.categories || [],
          offers,
        }
        const ymlString = yml(YmlObject, { validate: false }).end({ pretty: true })
        const ymlBuffer = Buffer.from(ymlString, "utf-8")
        const gzipAsync = promisify(gzip)
        const gzipedBuffer = await gzipAsync(ymlBuffer)
      
        const fileDTO = await fileModuleService.createFiles({
          filename: `${feed.file_name}.xml.gz`,
          mimeType: "application/gzip",
          content: gzipedBuffer.toString("base64"),
          access: "public",
        })

        if (offers.length === 0) {
          void log.event(
            "feed.empty",
            { feed_title: feed.title ?? undefined, categories: categoryIds.length },
            { level: "warn", message: `Feed ${feed.id} has no offers` }
          )
        }
        await log.finishRun(
          undefined,
          {
            offers: offers.length,
            products: productCategories.size,
            categories: categoryIds.length,
            bytes: gzipedBuffer.length,
            file_url: fileDTO.url,
          },
          { message: `Feed ${feed.id} generated: ${offers.length} offers from ${productCategories.size} products` }
        )

        return ({
          id: feed.id,
          file_id: fileDTO.id,
          file_url: fileDTO.url
        })
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e)
        await log.finishRun("failed", { error }, { message: `Feed ${feed.id} generation failed: ${error}` })
        throw e
      }
    }))

    return new StepResponse(generatedFeeds)
  }
)

export type RunFeedsWorkflowInput = {
  ids: string[]
}

export const runFeedsWorkflow = createWorkflow(
  'run-feeds-workflow',
  (input: WorkflowData<RunFeedsWorkflowInput>) => {
    const feed = getFeedsStep(input.ids)
    const generatedFeeds = GenerateFeedFilesStep(feed)
    const feedsToDelete = transform(
      generatedFeeds,
      (data) => data.map((item) => {
        return (item.id)
      })
    )
    deleteFeedFilesWorkflow.runAsStep({
      input: { ids: feedsToDelete },
    })
    const feedsToUpdate = transform(
      generatedFeeds,
      (data) => data.map((item) => {
        return ({
          id: item.id,
          file_path: item.file_url,
          last_export_at: new Date()
        })
      })
    )
    const updatedFeeds = updateFeedsWorkflow.runAsStep({
      input: feedsToUpdate,
    })

    return new WorkflowResponse(updatedFeeds)
  }
)