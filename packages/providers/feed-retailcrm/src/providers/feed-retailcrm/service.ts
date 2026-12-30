import type { Writable } from "stream"

import {
  AbstractFeedProvider,
  type CatalogPage,
  type CatalogSelection,
  type FeedContext,
  type FeedDescriptor,
  type FeedWriter,
} from "@gorgo/medusa-feed"
import { createTelemetryClient } from "@gorgo/telemetry"
import type { Logger } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"

import { descriptor } from "../../descriptor"
import { buildOffers, IcmlWriter, type IcmlOffer } from "../../lib/icml"
import { RETAILCRM_FEED_IDENTIFIER } from "../../lib/identifier"
import type { RetailcrmFeedSettings } from "../../types"

type Context = FeedContext<RetailcrmFeedSettings>

const isFilled = (value: unknown) => typeof value === "string" && value.length > 0

/** The catalog in ICML, the format RetailCRM (Simla.com) loads its products from. */
export class RetailcrmFeedProvider extends AbstractFeedProvider<
  RetailcrmFeedSettings,
  IcmlOffer
> {
  static identifier = RETAILCRM_FEED_IDENTIFIER
  private static telemetry_ = createTelemetryClient({ packageDir: __dirname })

  constructor(deps: { logger: Logger }, options?: Record<string, unknown>) {
    super(deps, options)
    RetailcrmFeedProvider.telemetry_.track("plugin.started")
  }

  get descriptor(): FeedDescriptor {
    return descriptor
  }

  getSelection({ sales_channel_id, currency_code }: RetailcrmFeedSettings): CatalogSelection {
    return { sales_channel_id, currency_code, with_availability: true }
  }

  buildItems({ products, prices, availability }: CatalogPage, ctx: Context): IcmlOffer[] {
    const { product_url_template, weight_unit, dimension_unit } = ctx.settings
    return products.flatMap((product) =>
      buildOffers(product, {
        prices,
        availability,
        productUrlTemplate: product_url_template,
        weightUnit: weight_unit,
        dimensionUnit: dimension_unit,
        logger: ctx.logger,
      })
    )
  }

  createWriter(out: Writable, { feed, settings, logger }: Context): FeedWriter<IcmlOffer> {
    const writer = new IcmlWriter(out, logger)
    return {
      start: async ({ categories, date }) => {
        await writer.start({
          name: settings.shop_name || feed.title || feed.file_name,
          company: settings.company,
          date,
        })
        await writer.writeCategories(
          categories.map(({ id, name, parent_category_id }) => ({
            id,
            name,
            parentId: parent_category_id,
          }))
        )
      },
      writeItems: async (offers) => {
        const { offersWritten, offersSkipped } = writer
        await writer.writeOffers(offers)
        return {
          written: writer.offersWritten - offersWritten,
          skipped: writer.offersSkipped - offersSkipped,
        }
      },
      end: () => writer.end(),
    }
  }

  /**
   * Only the shape is checked. Limits and formats are the writer's job: it skips
   * an offer it cannot write instead of failing the whole feed.
   */
  validateItems(items: unknown[]): IcmlOffer[] {
    const bad = items.findIndex((item) => {
      const { id, productId } = (item ?? {}) as Partial<IcmlOffer>
      return !isFilled(id) || !isFilled(productId)
    })
    if (bad !== -1) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `RetailCRM feed: offers[${bad}] has no string id and productId`
      )
    }
    return items as IcmlOffer[]
  }
}
