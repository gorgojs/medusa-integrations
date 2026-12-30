import type { CatalogProduct, CatalogVariant } from "@gorgo/medusa-feed"
import type { Logger } from "@medusajs/framework/types"

import { paramCode, RESERVED_PARAM_CODES } from "./codes"
import { toCm, toKg } from "./units"
import type {
  DimensionUnit,
  IcmlDimensions,
  IcmlOffer,
  IcmlParam,
  WeightUnit,
} from "./types"

export type BuildOffersContext = {
  /** Variant id to its calculated price in the feed currency. */
  prices: Map<string, number>
  /** Variant id to the quantity available in the feed's sales channel. */
  availability: Map<string, number | null | undefined>
  /** `https://shop.example/products/{handle}`; no URL when empty. */
  productUrlTemplate?: string | null
  weightUnit: WeightUnit
  dimensionUnit: DimensionUnit
  logger: Logger
}

export const ARTICLE_PARAM_NAME = "Article"

const isHttpUrl = (url: string | null | undefined): url is string =>
  typeof url === "string" && /^https?:\/\//i.test(url.trim())

const productPictures = (product: CatalogProduct): string[] => {
  const urls = [product.thumbnail, ...(product.images ?? []).map((i) => i?.url)]
  return Array.from(
    new Set(urls.filter(isHttpUrl).map((url) => url.trim()))
  )
}

const productUrl = (
  product: CatalogProduct,
  template: string | null | undefined
): string | undefined => {
  if (!template || !product.handle) {
    return undefined
  }
  return template.split("{handle}").join(encodeURIComponent(product.handle))
}

/**
 * Codes for the product's options, keyed by option id and by title, so that
 * every variant of a product gets the same code for the same option.
 */
const optionCodes = (product: CatalogProduct): Map<string, string> => {
  const taken = new Set<string>(RESERVED_PARAM_CODES)
  const codes = new Map<string, string>()
  const add = (key: string, title: string) => {
    if (!codes.has(key)) {
      codes.set(key, paramCode(title, taken, codes.size + 1))
    }
  }

  for (const option of product.options ?? []) {
    if (option?.title) {
      add(option.id, option.title)
    }
  }
  // Options a variant points to that the product did not list.
  for (const variant of product.variants ?? []) {
    for (const value of variant?.options ?? []) {
      const option = value?.option
      if (option?.title) {
        add(option.id ?? option.title, option.title)
      }
    }
  }
  return codes
}

const optionParams = (
  product: CatalogProduct,
  variant: CatalogVariant,
  codes: Map<string, string>
): IcmlParam[] => {
  const titles = new Map(
    (product.options ?? []).map((option) => [option.id, option.title])
  )
  const params: IcmlParam[] = []
  for (const value of variant.options ?? []) {
    const optionId = value?.option?.id ?? value?.option_id ?? undefined
    const title =
      value?.option?.title ?? (optionId ? titles.get(optionId) : undefined)
    const code = optionId ? codes.get(optionId) : undefined
    const text = value?.value?.trim()
    if (!title || !code || !text) {
      continue
    }
    params.push({ code, name: title, value: text })
  }
  return params
}

const pick = <K extends "weight" | "length" | "width" | "height">(
  variant: CatalogVariant,
  product: CatalogProduct,
  key: K
) => variant[key] ?? product[key]

const dimensions = (
  variant: CatalogVariant,
  product: CatalogProduct,
  unit: DimensionUnit
): IcmlDimensions | undefined => {
  const length = toCm(pick(variant, product, "length"), unit)
  const width = toCm(pick(variant, product, "width"), unit)
  const height = toCm(pick(variant, product, "height"), unit)
  return length && width && height ? { length, width, height } : undefined
}

const barcode = (variant: CatalogVariant): string | undefined =>
  [variant.barcode, variant.ean, variant.upc]
    .map((value) => value?.trim())
    .find((value): value is string => Boolean(value))

/**
 * The offers of one Medusa product, one per variant. `id` is the variant id,
 * the same `offer.externalId` the RetailCRM CRM integration sends with order
 * items, so order items bind to the feed's offers. Values are in ICML units
 * but not yet within the ICML limits: the writer enforces those.
 */
export const buildOffers = (
  product: CatalogProduct,
  ctx: BuildOffersContext
): IcmlOffer[] => {
  const variants = (product.variants ?? []).filter(Boolean)
  if (!variants.length) {
    ctx.logger.debug(
      `buildOffers: product ${product.id} has no variants, no offers written`
    )
    return []
  }

  const single = variants.length === 1
  const productActivity = product.status === "published" ? undefined : "N"
  const pictures = productPictures(product)
  const categoryIds = Array.from(
    new Set((product.categories ?? []).map((c) => c?.id).filter(Boolean))
  ) as string[]
  const url = productUrl(product, ctx.productUrlTemplate)
  const codes = optionCodes(product)

  return variants.map((variant) => {
    const variantTitle = variant.title?.trim()
    const offer: IcmlOffer = {
      id: variant.id,
      productId: product.id,
      name:
        single || !variantTitle
          ? product.title
          : `${product.title} ${variantTitle}`,
      productName: product.title,
      categoryIds,
      pictures,
      params: [],
    }

    if (productActivity) {
      offer.productActivity = productActivity
    }
    if (url) {
      offer.url = url
    }

    const price = ctx.prices.get(variant.id)
    if (price !== undefined && price !== null) {
      offer.price = price
    }

    if (variant.manage_inventory !== false) {
      const quantity = ctx.availability.get(variant.id)
      if (quantity !== undefined && quantity !== null) {
        offer.quantity = Math.max(0, Math.floor(quantity))
      }
    }

    const sku = variant.sku?.trim()
    if (sku) {
      offer.xmlId = sku
      offer.params.push({ code: "article", name: ARTICLE_PARAM_NAME, value: sku })
    }
    offer.params.push(...optionParams(product, variant, codes))

    const weight = toKg(pick(variant, product, "weight"), ctx.weightUnit)
    if (weight) {
      offer.weight = weight
    }
    const size = dimensions(variant, product, ctx.dimensionUnit)
    if (size) {
      offer.dimensions = size
    }

    const code = barcode(variant)
    if (code) {
      offer.barcode = code
    }

    return offer
  })
}
