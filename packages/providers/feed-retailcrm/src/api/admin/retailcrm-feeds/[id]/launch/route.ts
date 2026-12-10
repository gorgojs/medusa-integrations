import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { readyFeedSettings } from "../../../../../lib/generate"
import { RETAILCRM_FEED_MODULE } from "../../../../../modules/retailcrm-feed"
import type RetailcrmFeedModuleService from "../../../../../modules/retailcrm-feed/service"
import type { RetailcrmFeedDTO } from "../../../../../types/feed"
import { runRetailcrmFeedsWorkflow } from "../../../../../workflows"
import { retrieveRetailcrmFeed } from "../../helpers"

/**
 * Generates the feed now and answers with how it went: the run result is
 * `generated`, `failed` (with the error) or `busy` (another run holds the
 * feed). A missing feed is 404 and a feed with incomplete or invalid
 * settings is 400, both before the run.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const { id } = req.params
  const service = req.scope.resolve<RetailcrmFeedModuleService>(
    RETAILCRM_FEED_MODULE
  )

  const [feed] = (await service.listRetailcrmFeeds({
    id,
  })) as RetailcrmFeedDTO[]
  if (!feed) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `RetailCRM feed with id: ${id} was not found`
    )
  }

  readyFeedSettings(feed)

  const { result: results } = await runRetailcrmFeedsWorkflow(req.scope).run({
    input: { ids: [id] },
  })
  const result = results.find((item) => item.id === id) ?? {
    id,
    status: "busy" as const,
  }

  const retailcrm_feed = await retrieveRetailcrmFeed(req.scope, id)

  res.status(200).json({ retailcrm_feed, result })
}
