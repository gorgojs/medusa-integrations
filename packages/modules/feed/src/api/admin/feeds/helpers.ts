import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { publicFeedPath } from "../../../lib/file"
import type FeedModuleService from "../../../modules/feed/service"
import type { FeedDTO } from "../../../types/feed"
import { resolveFeedService } from "../../../utils/feed-service"
import { feedRetrieveFields } from "./query-config"

/** Fields `toAdminFeed` needs whatever fields the request asked for. */
const REQUIRED_FIELDS = ["id", "provider_id", "integration_id", "file_name", "file_key"]

export const withRequiredFields = (fields: string[]) =>
  Array.from(new Set([...fields, ...REQUIRED_FIELDS]))

/** A feed as the Admin API returns it. */
export const toAdminFeed = <T extends FeedDTO>(service: FeedModuleService, feed: T) => {
  const registration = service.findFeedRegistration(feed)
  return {
    ...feed,
    provider_connected: Boolean(registration),
    public_path: publicFeedPath(feed, registration),
  }
}

/** Reads one feed through the query graph; throws `NOT_FOUND` when it does not exist. */
export const retrieveFeed = async (
  scope: Pick<MedusaContainer, "resolve">,
  id: string,
  fields: string[] = feedRetrieveFields
) => {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const {
    data: [feed],
  } = await query.graph(
    { entity: "feed", filters: { id }, fields: withRequiredFields(fields) },
    { throwIfKeyNotFound: true }
  )
  return toAdminFeed(resolveFeedService(scope), feed as unknown as FeedDTO)
}
