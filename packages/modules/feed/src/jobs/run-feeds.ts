import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { FEED_MODULE } from "../modules/feed"
import { isOwnFeedService } from "../utils/feed-service"
import { runFeedsWorkflow } from "../workflows/run-feeds"

/**
 * Every minute, generates the active feeds whose schedule has passed. Logs at
 * `info` only when a feed was generated.
 */
export default async function runFeedsJob(container: MedusaContainer) {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)

  if (!isOwnFeedService(container.resolve(FEED_MODULE, { allowUnregistered: true }))) {
    logger.error(
      `[feed] Another module is registered as "${FEED_MODULE}", so @gorgo/medusa-feed cannot generate feeds. ` +
        `Remove "@gorgo/medusa-feed-yandex/modules/feed" from "modules" in medusa-config.`
    )
    return
  }

  const { result } = await runFeedsWorkflow(container).run({ input: { ids: [] } })

  const generated = result.flatMap((feed) => (feed.status === "generated" ? [feed] : []))
  if (generated.length) {
    const items = generated.reduce((sum, feed) => sum + feed.items, 0)
    logger.info(`Feeds generated: ${generated.length}, items: ${items}`)
  }
}

export const config = {
  name: "run-feeds",
  schedule: "* * * * *",
}
