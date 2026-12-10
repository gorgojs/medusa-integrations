import {
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework"
import type { MiddlewareRoute } from "@medusajs/framework/http"

import * as queryConfig from "./query-config"
import {
  AdminCreateRetailcrmFeed,
  AdminGetRetailcrmFeedsParams,
} from "./validators"

export const adminRetailcrmFeedsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/retailcrm-feeds",
    middlewares: [
      validateAndTransformQuery(
        AdminGetRetailcrmFeedsParams,
        queryConfig.listTransformQueryConfig
      ),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/retailcrm-feeds",
    middlewares: [
      validateAndTransformBody(AdminCreateRetailcrmFeed),
      validateAndTransformQuery(
        AdminGetRetailcrmFeedsParams,
        queryConfig.retrieveTransformQueryConfig
      ),
    ],
  },
]
