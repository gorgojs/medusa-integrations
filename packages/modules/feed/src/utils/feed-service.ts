import type { MedusaContainer } from "@medusajs/framework/types"

import { FEED_MODULE } from "../modules/feed"
import type FeedModuleService from "../modules/feed/service"

export const resolveFeedService = (
  container: Pick<MedusaContainer, "resolve">
): FeedModuleService => container.resolve<FeedModuleService>(FEED_MODULE)

/** Whether the service under the `feed` key is this module's, and not another package's. */
export const isOwnFeedService = (service: unknown): service is FeedModuleService =>
  typeof (service as FeedModuleService | undefined)?.listFeedRegistrations === "function"
