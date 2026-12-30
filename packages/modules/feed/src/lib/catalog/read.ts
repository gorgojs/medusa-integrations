import {
  getVariantAvailability,
  QueryContext,
} from "@medusajs/framework/utils"

import type { CatalogCategory, CatalogProduct, CatalogSelection } from "../../types/catalog"

/**
 * The part of Query this module uses, so tests can pass a fake.
 */
export type CatalogQuery = {
  graph: (config: Record<string, any>, options?: Record<string, any>) => Promise<{
    data: any[]
    metadata?: Record<string, any>
  }>
}

/** Products per page. All variants of a product stay on its page. */
export const PRODUCT_PAGE_SIZE = 100

/**
 * Variants priced per Query call. Query priced only the first 4000 price
 * sets of one call (medusa#16998), so prices go in smaller chunks.
 */
export const PRICE_CHUNK_SIZE = 1000

const CATEGORY_PAGE_SIZE = 1000

export const PRODUCT_FIELDS = [
  "id",
  "title",
  "handle",
  "status",
  "description",
  "thumbnail",
  "weight",
  "length",
  "width",
  "height",
  "metadata",
  "type.id",
  "type.value",
  "collection.id",
  "collection.title",
  "images.url",
  "images.rank",
  "categories.id",
  "options.id",
  "options.title",
  "variants.id",
  "variants.title",
  "variants.sku",
  "variants.barcode",
  "variants.ean",
  "variants.upc",
  "variants.weight",
  "variants.length",
  "variants.width",
  "variants.height",
  "variants.manage_inventory",
  "variants.variant_rank",
  "variants.options.value",
  "variants.options.option_id",
  "variants.options.option.id",
  "variants.options.option.title",
]

const chunk = <T>(values: T[], size: number): T[][] => {
  const chunks: T[][] = []
  for (let i = 0; i < values.length; i += size) {
    chunks.push(values.slice(i, i + size))
  }
  return chunks
}

const byRank =
  <T>(rank: (value: T) => number | null | undefined) =>
  (a: T, b: T) =>
    (rank(a) ?? 0) - (rank(b) ?? 0)

/**
 * Every product category of the store. Inactive and internal ones are
 * included: a product in such a category still sells.
 */
export const readCategories = async (
  query: CatalogQuery
): Promise<CatalogCategory[]> => {
  const categories: CatalogCategory[] = []
  for (let skip = 0; ; skip += CATEGORY_PAGE_SIZE) {
    const { data } = await query.graph({
      entity: "product_category",
      fields: ["id", "name", "parent_category_id"],
      pagination: { skip, take: CATEGORY_PAGE_SIZE, order: { id: "ASC" } },
    })
    for (const category of data) {
      categories.push({
        id: category.id,
        name: category.name,
        parent_category_id: category.parent_category_id ?? null,
      })
    }
    if (data.length < CATEGORY_PAGE_SIZE) {
      return categories
    }
  }
}

export type ProductPage = {
  products: CatalogProduct[]
  /** The cursor of the next page; `null` when there are no more products. */
  last: string | null
}

const isSelected = (
  product: CatalogProduct,
  { status, category_ids }: CatalogSelection
): boolean =>
  (!status || status.includes(product.status ?? "")) &&
  (!category_ids ||
    (product.categories ?? []).some((category) => category_ids.includes(category?.id)))

/** The ids after the cursor, from the channel's link or from the products themselves. */
const readProductIds = async (
  query: CatalogQuery,
  selection: CatalogSelection,
  after: string | null,
  take: number
): Promise<string[]> => {
  const cursor = after ? { $gt: after } : undefined
  // Without `skip` Query ignores `take` for a link and returns all its rows.
  const page = { skip: 0, take }
  if (selection.sales_channel_id) {
    const { data } = await query.graph({
      entity: "product_sales_channel",
      fields: ["product_id"],
      filters: {
        sales_channel_id: selection.sales_channel_id,
        ...(cursor && { product_id: cursor }),
      },
      pagination: { ...page, order: { product_id: "ASC" } },
    })
    return data.map((link) => link.product_id).filter(Boolean)
  }
  const { data } = await query.graph({
    entity: "product",
    fields: ["id"],
    filters: {
      ...(cursor && { id: cursor }),
      ...(selection.status && { status: selection.status }),
      ...(selection.category_ids && { categories: { id: selection.category_ids } }),
    },
    pagination: { ...page, order: { id: "ASC" } },
  })
  return data.map((product) => product.id)
}

/**
 * One page of the selected products in the order of their ids. Pages follow a
 * cursor and not an offset, so a product that leaves the selection meanwhile
 * does not shift the others.
 */
export const readProductPage = async (
  query: CatalogQuery,
  {
    selection,
    after,
    take = PRODUCT_PAGE_SIZE,
  }: { selection: CatalogSelection; after: string | null; take?: number }
): Promise<ProductPage> => {
  const ids = Array.from(new Set(await readProductIds(query, selection, after, take)))
  if (!ids.length) {
    return { products: [], last: null }
  }

  const { data } = await query.graph({
    entity: "product",
    fields: Array.from(new Set([...PRODUCT_FIELDS, ...(selection.product_fields ?? [])])),
    filters: { id: ids },
  })

  const byId = new Map<string, CatalogProduct>(
    data.map((product: CatalogProduct) => [
      product.id,
      {
        ...product,
        images: [...(product.images ?? [])].sort(byRank((i) => i?.rank)),
        variants: [...(product.variants ?? [])].sort(
          byRank((v) => v?.variant_rank)
        ),
      },
    ])
  )

  return {
    products: ids
      .map((id) => byId.get(id))
      .filter((product): product is CatalogProduct => Boolean(product))
      .filter((product) => isSelected(product, selection)),
    last: ids[ids.length - 1],
  }
}

/**
 * Calculated prices of the variants in `currencyCode`, in chunks of
 * {@link PRICE_CHUNK_SIZE}. A variant without a price in the currency is
 * left out of the map.
 */
export const readPrices = async (
  query: CatalogQuery,
  variantIds: string[],
  currencyCode: string
): Promise<Map<string, number>> => {
  const prices = new Map<string, number>()
  for (const ids of chunk(variantIds, PRICE_CHUNK_SIZE)) {
    const { data } = await query.graph({
      entity: "variant",
      fields: ["id", "calculated_price.calculated_amount"],
      filters: { id: ids },
      context: {
        calculated_price: QueryContext({ currency_code: currencyCode }),
      },
    })
    for (const variant of data) {
      const amount = variant?.calculated_price?.calculated_amount
      if (amount !== null && amount !== undefined && Number.isFinite(Number(amount))) {
        prices.set(variant.id, Number(amount))
      }
    }
  }
  return prices
}

/**
 * Quantity available in the sales channel's stock locations. `null` for a
 * variant without inventory items.
 */
export const readAvailability = async (
  query: CatalogQuery,
  variantIds: string[],
  salesChannelId: string
): Promise<Map<string, number | null>> => {
  if (!variantIds.length) {
    return new Map()
  }
  const availability = await getVariantAvailability(query as any, {
    variant_ids: variantIds,
    sales_channel_id: salesChannelId,
  })
  return new Map(
    Object.entries(availability).map(([id, value]) => [
      id,
      value?.availability ?? null,
    ])
  )
}
