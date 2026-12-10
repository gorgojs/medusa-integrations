import { createFindParams } from "@medusajs/medusa/api/utils/validators"
import { z } from "zod"

import { RetailcrmFeedSettingsSchema } from "../../../types/settings"

/** The file name is part of the public link, so it stays URL-safe. */
export const RETAILCRM_FEED_FILE_NAME_PATTERN = /^[a-z0-9_-]+$/

export const AdminGetRetailcrmFeedsParams = createFindParams({
  limit: 20,
  offset: 0,
})

export const AdminCreateRetailcrmFeed = z.object({
  title: z.string().trim().min(1).max(255),
  file_name: z
    .string()
    .min(1)
    .max(100)
    .regex(
      RETAILCRM_FEED_FILE_NAME_PATTERN,
      "File name may contain only lowercase letters, digits, hyphens and underscores"
    ),
  is_active: z.boolean().optional(),
  schedule: z.number().int().min(1).max(525600).optional(),
  settings: RetailcrmFeedSettingsSchema.optional(),
})

export type AdminGetRetailcrmFeedsParamsType = z.infer<
  typeof AdminGetRetailcrmFeedsParams
>
export type AdminCreateRetailcrmFeedType = z.infer<
  typeof AdminCreateRetailcrmFeed
>
