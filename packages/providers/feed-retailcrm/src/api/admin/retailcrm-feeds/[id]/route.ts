import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import {
  deleteRetailcrmFeedsWorkflow,
  updateRetailcrmFeedsWorkflow,
} from "../../../../workflows"
import { retrieveRetailcrmFeed } from "../helpers"
import type { AdminUpdateRetailcrmFeedType } from "./validators"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const retailcrm_feed = await retrieveRetailcrmFeed(
    req.scope,
    req.params.id,
    req.queryConfig?.fields
  )

  res.json({ retailcrm_feed })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<AdminUpdateRetailcrmFeedType>,
  res: MedusaResponse
) => {
  const { id } = req.params

  await updateRetailcrmFeedsWorkflow(req.scope).run({
    input: [{ ...req.validatedBody, id }],
  })

  const retailcrm_feed = await retrieveRetailcrmFeed(
    req.scope,
    id,
    req.queryConfig?.fields
  )

  res.json({ retailcrm_feed })
}

export const DELETE = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const { id } = req.params

  await deleteRetailcrmFeedsWorkflow(req.scope).run({
    input: { ids: [id] },
  })

  res.status(200).json({
    id,
    object: "retailcrm_feed",
    deleted: true,
  })
}
