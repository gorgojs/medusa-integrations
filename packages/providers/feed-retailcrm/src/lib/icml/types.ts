/**
 * Shapes of the ICML file, in ICML units: prices in the feed currency,
 * weight in kilograms, dimensions in centimeters.
 */

export type IcmlShop = {
  name: string
  company?: string | null
  date: Date
}

export type IcmlCategory = {
  id: string
  parentId?: string | null
  name: string
}

export type IcmlParam = {
  code: string
  name: string
  value: string
}

export type IcmlUnit = {
  code: string
  name?: string
  sym?: string
}

export type IcmlDimensions = {
  length: number
  width: number
  height: number
}

export type IcmlOffer = {
  id: string
  productId: string
  quantity?: number
  activity?: "Y" | "N"
  productActivity?: "Y" | "N"
  url?: string
  price?: number
  purchasePrice?: number
  categoryIds: string[]
  pictures: string[]
  name: string
  productName: string
  xmlId?: string
  params: IcmlParam[]
  vendor?: string
  unit?: IcmlUnit
  vatRate?: string
  dimensions?: IcmlDimensions
  weight?: number
  barcode?: string
  markingProvider?: "chestny_znak" | "giis_dmdk" | "none"
}

/**
 * The part of a Medusa product the generator reads. Phase 3 fills it from
 * `query.graph`; every field the catalog may lack is optional or nullable.
 */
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

export type CatalogProduct = {
  id: string
  title: string
  handle?: string | null
  status?: string | null
  thumbnail?: string | null
  weight?: number | null
  length?: number | null
  width?: number | null
  height?: number | null
  images?: { url: string; rank?: number | null }[] | null
  categories?: { id: string }[] | null
  options?: { id: string; title: string }[] | null
  variants?: CatalogVariant[] | null
}

export type WeightUnit = "g" | "kg"
export type DimensionUnit = "mm" | "cm" | "m"
