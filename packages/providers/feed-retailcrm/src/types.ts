import type { DimensionUnit, WeightUnit } from "./lib/icml"

export type { IcmlOffer, IcmlParam } from "./lib/icml"

/** Settings of a RetailCRM feed, as the `setItems` hook gets them. */
export type RetailcrmFeedSettings = {
  shop_name?: string
  company?: string
  sales_channel_id: string
  currency_code: string
  product_url_template?: string
  weight_unit: WeightUnit
  dimension_unit: DimensionUnit
}
