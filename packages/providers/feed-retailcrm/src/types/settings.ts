import { z } from "zod"

export const RetailcrmFeedSettingsSchema = z.object({
  shop_name: z.string().max(255).optional(),
  company: z.string().max(255).optional(),
  sales_channel_id: z.string().optional(),
  currency_code: z
    .string()
    .regex(/^[a-z]{3}$/, "Currency code must be three lowercase letters")
    .optional(),
  product_url_template: z
    .string()
    .regex(/^https?:\/\//, "Must start with http:// or https://")
    .refine((value) => value.includes("{handle}"), {
      message: "Must contain {handle}",
    })
    .optional(),
  weight_unit: z.enum(["g", "kg"]).default("g"),
  dimension_unit: z.enum(["mm", "cm", "m"]).default("cm"),
})

export type RetailcrmFeedSettings = z.infer<typeof RetailcrmFeedSettingsSchema>

/**
 * A feed can be generated only when a sales channel and a currency are chosen.
 */
export const isGenerationReady = (
  settings?: Partial<RetailcrmFeedSettings> | null
): boolean => Boolean(settings?.sales_channel_id && settings?.currency_code)
