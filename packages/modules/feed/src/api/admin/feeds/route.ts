import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import type FeedModuleService from "../../../modules/feed/service"
import type { FeedDTO } from "../../../types/feed"
import { resolveFeedService } from "../../../utils/feed-service"
import { createFeedsWorkflow } from "../../../workflows"
import { retrieveFeed, toAdminFeed, withRequiredFields } from "./helpers"
import { feedListFields } from "./query-config"
import type { AdminCreateFeedType } from "./validators"

/** A feed whose integration left the config counts as not linked, so it can be found and deleted. */
const linkedFilter = (service: FeedModuleService, linked: boolean) => {
  const active = service
    .listFeedRegistrations()
    .flatMap(({ integration_id }) => (integration_id ? [integration_id] : []))
  if (linked) {
    return { integration_id: { $in: active } }
  }
  return active.length
    ? { $or: [{ integration_id: null }, { integration_id: { $nin: active } }] }
    : {}
}

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const service = resolveFeedService(req.scope)
  const pagination = req.queryConfig?.pagination
  const { linked, ...filters } = (req.filterableFields ?? {}) as { linked?: boolean }
  const conditions = [
    filters,
    linked === undefined ? {} : linkedFilter(service, linked),
  ].filter((condition) => Object.keys(condition).length)

  const {
    data: feeds,
    metadata: { count, take, skip } = {},
  } = await query.graph({
    entity: "feed",
    fields: withRequiredFields(req.queryConfig?.fields ?? feedListFields),
    ...(conditions.length && { filters: { $and: conditions } }),
    pagination: {
      ...pagination,
      order: pagination?.order ?? { created_at: "DESC" },
    },
  })

  res.status(200).json({
    feeds: (feeds as unknown as FeedDTO[]).map((feed) => toAdminFeed(service, feed)),
    count,
    limit: take,
    offset: skip,
  })
}

export const POST = async (
  req: AuthenticatedMedusaRequest<AdminCreateFeedType>,
  res: MedusaResponse
) => {
  const { result } = await createFeedsWorkflow(req.scope).run({
    input: [req.validatedBody],
  })

  const feed = await retrieveFeed(req.scope, result[0].id, req.queryConfig?.fields)

  res.status(200).json({ feed })
}
