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

export type WeightUnit = "g" | "kg"
export type DimensionUnit = "mm" | "cm" | "m"
