import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { createRetailcrmFeedsWorkflow } from "../../../workflows"
import { retrieveRetailcrmFeed } from "./helpers"
import type { AdminCreateRetailcrmFeedType } from "./validators"

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const pagination = req.queryConfig?.pagination

  const {
    data: retailcrm_feeds,
    metadata: { count, take, skip } = {},
  } = await query.graph({
    entity: "retailcrm_feed",
    fields: req.queryConfig?.fields,
    filters: req.filterableFields,
    pagination: {
      ...pagination,
      order: pagination?.order ?? { created_at: "DESC" },
    },
  })

  res.status(200).json({
    retailcrm_feeds,
    count,
    limit: take,
    offset: skip,
  })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<AdminCreateRetailcrmFeedType>,
  res: MedusaResponse
) => {
  const { result } = await createRetailcrmFeedsWorkflow(req.scope).run({
    input: [req.validatedBody],
  })

  const retailcrm_feed = await retrieveRetailcrmFeed(
    req.scope,
    result[0].id,
    req.queryConfig?.fields
  )

  res.status(200).json({ retailcrm_feed })
}
