export type CatalogOptionValue = {
  value: string
  option_id?: string | null
  option?: { id: string; title: string } | null
}

export type CatalogVariant = {
  id: string
  title?: string | null
  sku?: string | null
  barcode?: string | null
  ean?: string | null
  upc?: string | null
  manage_inventory?: boolean | null
  variant_rank?: number | null
  weight?: number | null
  length?: number | null
  width?: number | null
  height?: number | null
  options?: CatalogOptionValue[] | null
}

/** The part of a Medusa product every feed gets. */
export type CatalogProduct = {
  id: string
  title: string
  handle?: string | null
  status?: string | null
  description?: string | null
  thumbnail?: string | null
  weight?: number | null
  length?: number | null
  width?: number | null
  height?: number | null
  type?: { id: string; value: string } | null
  collection?: { id: string; title: string } | null
  metadata?: Record<string, unknown> | null
  images?: { url: string; rank?: number | null }[] | null
  categories?: { id: string }[] | null
  options?: { id: string; title: string }[] | null
  variants?: CatalogVariant[] | null
}

export type CatalogCategory = {
  id: string
  name: string
  parent_category_id: string | null
}

/** Which products a feed exports and what to read about them. */
export type CatalogSelection = {
  sales_channel_id?: string
  category_ids?: string[]
  status?: string[]
  /** Prices are read only when it is set. */
  currency_code?: string
  /** Reads the stock of `sales_channel_id`, which it needs. */
  with_availability?: boolean
  /** Product fields on top of the base set, as Query names them. */
  product_fields?: string[]
}

/** One page of products with the prices and the stock of their variants. */
export type CatalogPage = {
  products: CatalogProduct[]
  /** Variant id to its calculated price. */
  prices: Map<string, number>
  /** Variant id to the available quantity; `null` without inventory items. */
  availability: Map<string, number | null>
}
