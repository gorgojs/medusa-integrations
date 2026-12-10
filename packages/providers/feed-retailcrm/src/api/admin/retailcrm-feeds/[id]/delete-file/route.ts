import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { deleteRetailcrmFeedFileWorkflow } from "../../../../../workflows"
import { retrieveRetailcrmFeed } from "../../helpers"

/** Deletes the feed's file; the public link answers 404 until the next generation. */
export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const { id } = req.params

  await deleteRetailcrmFeedFileWorkflow(req.scope).run({
    input: { ids: [id] },
  })

  const retailcrm_feed = await retrieveRetailcrmFeed(req.scope, id)

  res.status(200).json({ retailcrm_feed })
}
