import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { runRetailcrmFeedsWorkflow } from "../workflows/run-retailcrm-feeds"

/**
 * Every minute, generates the active RetailCRM feeds whose schedule has
 * passed. Logs at `info` only when a feed was generated.
 */
export default async function runRetailcrmFeedsJob(container: MedusaContainer) {
  const { result } = await runRetailcrmFeedsWorkflow(container).run({
    input: { ids: [] },
  })

  const generated = result.filter((feed) => feed.status === "generated")
  if (generated.length) {
    const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
    const offers = generated.reduce(
      (sum, feed) => sum + (feed.status === "generated" ? feed.offers : 0),
      0
    )
    logger.info(
      `RetailCRM feeds generated: ${generated.length}, offers: ${offers}`
    )
  }
}

export const config = {
  name: "run-retailcrm-feeds",
  schedule: "* * * * *",
}
