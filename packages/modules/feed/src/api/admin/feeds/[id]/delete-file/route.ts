import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { deleteFeedFileWorkflow } from "../../../../../workflows"
import { retrieveFeed } from "../../helpers"

/** Deletes the feed's file; the public link answers 404 until the next generation. */
export const POST = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const { id } = req.params

  await deleteFeedFileWorkflow(req.scope).run({
    input: { ids: [id] },
  })

  const feed = await retrieveFeed(req.scope, id)

  res.status(200).json({ feed })
}
