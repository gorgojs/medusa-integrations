import type {
  IFileModuleService,
  Logger,
  MedusaContainer,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"

import type { FeedRegistration } from "../modules/feed/utils"
import type { CatalogSelection } from "../types/catalog"
import type { FeedDTO } from "../types/feed"
import type { FeedContext } from "../types/provider"
import { errorMessage } from "../utils/error-message"
import { buildFeedItemsWorkflow } from "../workflows/build-feed-items"
import {
  readAvailability,
  readCategories,
  readPrices,
  readProductPage,
  type CatalogQuery,
} from "./catalog/read"
import { notRegistered } from "./feed-rules"
import { resolveFeedSettings } from "./linked"

export type GeneratedFeed = {
  file_key: string
  products: number
  items: number
  skipped: number
  ms: number
}

/** Checks that a feed can be generated and returns what its format will get. */
export const prepareFeed = async (
  container: Pick<MedusaContainer, "resolve">,
  feed: FeedDTO,
  registration: FeedRegistration | undefined
) => {
  if (!registration) {
    throw notRegistered(feed)
  }
  const settings = await resolveFeedSettings(container, feed, registration)
  if (!feed.file_name) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "File name is not set")
  }
  return { registration, settings, file_name: feed.file_name }
}

const readVariantData = async (
  query: CatalogQuery,
  variantIds: string[],
  { currency_code, sales_channel_id, with_availability }: CatalogSelection
) => {
  const [prices, availability] = await Promise.all([
    currency_code
      ? readPrices(query, variantIds, currency_code)
      : new Map<string, number>(),
    with_availability && sales_channel_id
      ? readAvailability(query, variantIds, sales_channel_id)
      : new Map<string, number | null>(),
  ])
  return { prices, availability }
}

/**
 * Writes the feed's file into the File Module page by page and returns its key.
 * The catalog is never held whole.
 *
 * On any error the unfinished file is deleted and the error is thrown; the
 * feed's previous file is left as it is.
 */
export const generateFeed = async (
  container: MedusaContainer,
  feed: FeedDTO,
  found: FeedRegistration | undefined,
  now: Date = new Date()
): Promise<GeneratedFeed> => {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve<CatalogQuery>(ContainerRegistrationKeys.QUERY)
  const files = container.resolve<IFileModuleService>(Modules.FILE)
  const started = Date.now()

  const { registration, settings, file_name } = await prepareFeed(container, feed, found)
  const { provider, identifier } = registration
  const { extension, mimeType } = provider.descriptor.file
  const selection = provider.getSelection(settings)
  const ctx: FeedContext<Record<string, unknown>> = {
    feed: { id: feed.id, title: feed.title, file_name },
    settings,
    logger,
  }

  const upload = await files.getUploadStream({
    filename: `${file_name}.${extension}`,
    mimeType,
    access: "public",
  })
  // Awaited once the file is written; until then a failed upload surfaces
  // through the stream, and this keeps its rejection from going unhandled.
  upload.promise.catch(() => undefined)

  let products = 0
  let items = 0
  let skipped = 0

  try {
    const writer = provider.createWriter(upload.writeStream, ctx)
    await writer.start({ categories: await readCategories(query), date: now })

    let after: string | null = null
    for (let page = 1; ; page++) {
      const pageStarted = Date.now()
      const batch = await readProductPage(query, { selection, after })
      if (!batch.last) {
        break
      }
      after = batch.last
      if (!batch.products.length) {
        continue
      }

      const variantIds = batch.products.flatMap((product) =>
        (product.variants ?? []).map((variant) => variant.id)
      )
      const built = provider.buildItems(
        {
          products: batch.products,
          ...(await readVariantData(query, variantIds, selection)),
        },
        ctx
      )

      const { result } = await buildFeedItemsWorkflow(container).run({
        input: {
          identifier,
          feed_id: feed.id,
          settings,
          products: batch.products,
          items: built,
        },
      })
      const checked = provider.validateItems?.(result) ?? result

      const counts = await writer.writeItems(checked)
      products += batch.products.length
      items += counts.written
      skipped += counts.skipped

      logger.debug(
        `generateFeed: feed ${feed.id} page ${page}: ${batch.products.length} products, ${checked.length} items, ${Date.now() - pageStarted} ms`
      )
    }

    await writer.end()
    const file = await upload.promise
    const result = {
      file_key: file.key ?? upload.fileKey,
      products,
      items,
      skipped,
      ms: Date.now() - started,
    }
    logger.debug(
      `generateFeed: feed ${feed.id} (${identifier}) done, file ${result.file_key}, ${products} products, ${items} items, ${skipped} skipped, ${result.ms} ms`
    )
    return result
  } catch (error) {
    upload.writeStream.destroy()
    await files.deleteFiles([upload.fileKey]).catch((deleteError) => {
      logger.warn(
        `generateFeed: feed ${feed.id}: could not delete the unfinished file ${upload.fileKey}: ${errorMessage(deleteError)}`
      )
    })
    throw error
  }
}
