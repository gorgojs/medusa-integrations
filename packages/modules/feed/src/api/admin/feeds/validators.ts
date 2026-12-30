import { z } from "@medusajs/deps/zod"
import { createFindParams } from "@medusajs/medusa/api/utils/validators"

import { FILE_NAME_MAX, FILE_NAME_PATTERN } from "../../../types/feed"

export const AdminGetFeedsParams = createFindParams({ limit: 20, offset: 0 }).extend({
  provider_id: z.union([z.string(), z.array(z.string())]).optional(),
  integration_id: z.union([z.string(), z.array(z.string())]).optional(),
  /** `true`: feeds set up in the Integration Module, `false`: all the others. */
  linked: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
})

export const AdminCreateFeed = z.object({
  provider_id: z.string().min(1),
  title: z.string().trim().min(1).max(255),
  file_name: z
    .string()
    .min(1)
    .max(FILE_NAME_MAX)
    .regex(
      FILE_NAME_PATTERN,
      "File name may contain only lowercase letters, digits, hyphens and underscores"
    ),
  is_active: z.boolean().optional(),
  schedule: z.number().int().min(1).max(525600).optional(),
  /** Checked against the format's descriptor when the feed is saved. */
  settings: z.record(z.string(), z.unknown()).optional(),
})

export type AdminGetFeedsParamsType = z.infer<typeof AdminGetFeedsParams>
export type AdminCreateFeedType = z.infer<typeof AdminCreateFeed>
