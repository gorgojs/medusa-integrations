import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { retailcrmFeedRetrieveFields } from "./query-config"

/** Reads one feed through the query graph; throws `NOT_FOUND` when it does not exist. */
export const retrieveRetailcrmFeed = async (
  scope: Pick<MedusaContainer, "resolve">,
  id: string,
  fields: string[] = retailcrmFeedRetrieveFields
) => {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [feed],
  } = await query.graph(
    { entity: "retailcrm_feed", filters: { id }, fields },
    { throwIfKeyNotFound: true }
  )
  return feed
}
