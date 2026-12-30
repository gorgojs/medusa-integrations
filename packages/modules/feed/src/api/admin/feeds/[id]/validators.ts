import { z } from "@medusajs/deps/zod"

import { AdminCreateFeed } from "../validators"

export const AdminGetFeedParams = z.object({
  fields: z.string().optional(),
})

/** A feed keeps its format; `settings` is replaced as a whole. */
export const AdminUpdateFeed = AdminCreateFeed.omit({ provider_id: true }).partial().strict()

export type AdminGetFeedParamsType = z.infer<typeof AdminGetFeedParams>
export type AdminUpdateFeedType = z.infer<typeof AdminUpdateFeed>
