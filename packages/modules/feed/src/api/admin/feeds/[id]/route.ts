import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { deleteFeedsWorkflow, updateFeedsWorkflow } from "../../../../workflows"
import { retrieveFeed } from "../helpers"
import type { AdminUpdateFeedType } from "./validators"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const feed = await retrieveFeed(req.scope, req.params.id, req.queryConfig?.fields)

  res.json({ feed })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<AdminUpdateFeedType>,
  res: MedusaResponse
) => {
  const { id } = req.params

  // Answers 404 for an unknown feed, before the workflow starts.
  await retrieveFeed(req.scope, id, ["id"])
  await updateFeedsWorkflow(req.scope).run({
    input: [{ ...req.validatedBody, id }],
  })

  const feed = await retrieveFeed(req.scope, id, req.queryConfig?.fields)

  res.json({ feed })
}

export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const { id } = req.params

  await deleteFeedsWorkflow(req.scope).run({
    input: { ids: [id] },
  })

  res.status(200).json({ id, object: "feed", deleted: true })
}
