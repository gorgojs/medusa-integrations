import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { prepareFeed } from "../../../../../lib/generate"
import type { FeedDTO } from "../../../../../types/feed"
import { resolveFeedService } from "../../../../../utils/feed-service"
import { runFeedsWorkflow } from "../../../../../workflows"
import { retrieveFeed } from "../../helpers"

/**
 * Generates the feed now and answers with how it went: the run result is
 * `generated`, `failed` (with the error) or `busy` (another run holds the
 * feed). A missing feed is 404, and a feed that has no provider or whose
 * settings are incomplete or invalid is 400, both before the run.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const { id } = req.params
  const service = resolveFeedService(req.scope)

  const [row] = (await service.listFeeds({ id })) as FeedDTO[]
  if (!row) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Feed with id: ${id} was not found`
    )
  }

  await prepareFeed(req.scope, row, service.findFeedRegistration(row))

  const { result: results } = await runFeedsWorkflow(req.scope).run({
    input: { ids: [id] },
  })
  const result = results.find((item) => item.id === id) ?? {
    id,
    status: "busy" as const,
  }

  const feed = await retrieveFeed(req.scope, id)

  res.status(200).json({ feed, result })
}
