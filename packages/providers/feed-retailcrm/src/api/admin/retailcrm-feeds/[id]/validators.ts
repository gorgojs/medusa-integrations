import { z } from "zod"

import { AdminCreateRetailcrmFeed } from "../validators"

export const AdminGetRetailcrmFeedParams = z.object({
  fields: z.string().optional(),
})

/** Every field of a feed may change; `settings` is replaced as a whole. */
export const AdminUpdateRetailcrmFeed = AdminCreateRetailcrmFeed.partial()

export type AdminGetRetailcrmFeedParamsType = z.infer<
  typeof AdminGetRetailcrmFeedParams
>
export type AdminUpdateRetailcrmFeedType = z.infer<
  typeof AdminUpdateRetailcrmFeed
>
