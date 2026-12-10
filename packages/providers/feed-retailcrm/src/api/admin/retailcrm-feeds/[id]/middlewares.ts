import {
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework"
import type { MiddlewareRoute } from "@medusajs/framework/http"

import * as queryConfig from "./query-config"
import {
  AdminGetRetailcrmFeedParams,
  AdminUpdateRetailcrmFeed,
} from "./validators"

export const adminRetailcrmFeedByIdMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/retailcrm-feeds/:id",
    middlewares: [
      validateAndTransformQuery(
        AdminGetRetailcrmFeedParams,
        queryConfig.retrieveTransformQueryConfig
      ),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/retailcrm-feeds/:id",
    middlewares: [
      validateAndTransformBody(AdminUpdateRetailcrmFeed),
      validateAndTransformQuery(
        AdminGetRetailcrmFeedParams,
        queryConfig.retrieveTransformQueryConfig
      ),
    ],
  },
]
