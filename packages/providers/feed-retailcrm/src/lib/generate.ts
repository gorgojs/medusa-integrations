import type {
  IFileModuleService,
  Logger,
  MedusaContainer,
} from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"

import type { RetailcrmFeedDTO } from "../types/feed"
import {
  isGenerationReady,
  RetailcrmFeedSettingsSchema,
  type RetailcrmFeedSettings,
} from "../types/settings"
import { errorMessage } from "../utils/error-message"
import { buildRetailcrmFeedOffersWorkflow } from "../workflows/build-retailcrm-feed-offers"
import {
  PRODUCT_PAGE_SIZE,
  readAvailability,
  readCategories,
  readPrices,
  readProductPage,
  type CatalogQuery,
} from "./catalog/read"
import { buildOffers, IcmlWriter } from "./icml"

export type GeneratedRetailcrmFeed = {
  file_key: string
  products: number
  offers: number
  skipped: number
  ms: number
}

type ReadySettings = RetailcrmFeedSettings & {
  sales_channel_id: string
  currency_code: string
}

/**
 * The feed's settings, checked. Throws `INVALID_DATA` when they do not parse
 * or lack the sales channel or the currency.
 */
export const readyFeedSettings = (feed: RetailcrmFeedDTO): ReadySettings => {
  const parsed = RetailcrmFeedSettingsSchema.safeParse(feed.settings ?? {})
  if (!parsed.success) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Settings invalid: ${parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ")}`
    )
  }
  if (!isGenerationReady(parsed.data)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Settings incomplete: choose a sales channel and a currency"
    )
  }
  return parsed.data as ReadySettings
}

/**
 * Writes the feed's ICML file into the File module page by page and returns
 * the new file's key. The catalog is never held whole: each page of
 * products is read, priced, passed through the `setOffers` hook and written
 * before the next one is read.
 *
 * On any error the upload is destroyed, the unfinished file is deleted and
 * the error is thrown; the feed's previous file is left as it is.
 */
export const generateRetailcrmFeed = async (
  container: MedusaContainer,
  feed: RetailcrmFeedDTO,
  now: Date = new Date()
): Promise<GeneratedRetailcrmFeed> => {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve<CatalogQuery>(ContainerRegistrationKeys.QUERY)
  const files = container.resolve<IFileModuleService>(Modules.FILE)
  const started = Date.now()
  const settings = readyFeedSettings(feed)

  logger.debug(
    `generateRetailcrmFeed: feed ${feed.id} started, sales channel ${settings.sales_channel_id}, currency ${settings.currency_code}`
  )

  const upload = await files.getUploadStream({
    filename: `${feed.file_name}.xml`,
    mimeType: "application/xml",
    access: "public",
  })
  // Awaited once the file is written; until then a failed upload surfaces
  // through the stream, and this keeps its rejection from going unhandled.
  upload.promise.catch(() => undefined)

  const writer = new IcmlWriter(upload.writeStream, logger)
  let products = 0

  try {
    await writer.start({
      name: settings.shop_name || feed.title,
      company: settings.company,
      date: now,
    })
    await writer.writeCategories(await readCategories(query))

    for (let page = 1, skip = 0; ; page++, skip += PRODUCT_PAGE_SIZE) {
      const pageStarted = Date.now()
      const batch = await readProductPage(query, {
        salesChannelId: settings.sales_channel_id,
        skip,
        take: PRODUCT_PAGE_SIZE,
      })

      if (batch.products.length) {
        const variantIds = batch.products.flatMap((product) =>
          (product.variants ?? []).map((variant) => variant.id)
        )
        const [prices, availability] = await Promise.all([
          readPrices(query, variantIds, settings.currency_code),
          readAvailability(query, variantIds, settings.sales_channel_id),
        ])

        const built = batch.products.flatMap((product) =>
          buildOffers(product, {
            prices,
            availability,
            productUrlTemplate: settings.product_url_template,
            weightUnit: settings.weight_unit,
            dimensionUnit: settings.dimension_unit,
            logger,
          })
        )

        const { result: offers } = await buildRetailcrmFeedOffersWorkflow(
          container
        ).run({
          input: {
            feed_id: feed.id,
            settings,
            products: batch.products,
            offers: built,
          },
        })

        await writer.writeOffers(offers)
        products += batch.products.length

        logger.debug(
          `generateRetailcrmFeed: feed ${feed.id} page ${page}: ${batch.products.length} products, ${offers.length} offers, ${Date.now() - pageStarted} ms`
        )
      }

      if (batch.count < PRODUCT_PAGE_SIZE) {
        break
      }
    }

    await writer.end()
    const file = await upload.promise
    const result = {
      file_key: file.key ?? upload.fileKey,
      products,
      offers: writer.offersWritten,
      skipped: writer.offersSkipped,
      ms: Date.now() - started,
    }

    logger.debug(
      `generateRetailcrmFeed: feed ${feed.id} done, file ${result.file_key}, ${result.products} products, ${result.offers} offers, ${result.skipped} skipped, ${result.ms} ms`
    )
    return result
  } catch (error) {
    upload.writeStream.destroy()
    await files.deleteFiles([upload.fileKey]).catch((deleteError) => {
      logger.warn(
        `generateRetailcrmFeed: feed ${feed.id}: could not delete the unfinished file ${upload.fileKey}: ${errorMessage(deleteError)}`
      )
    })
    throw error
  }
}
