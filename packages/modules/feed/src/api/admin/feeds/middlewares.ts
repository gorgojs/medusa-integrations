import {
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework"
import type { MiddlewareRoute } from "@medusajs/framework/http"

import * as queryConfig from "./query-config"
import { AdminGetFeedParams } from "./[id]/validators"
import { AdminCreateFeed, AdminGetFeedsParams } from "./validators"

export const adminFeedsMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/feeds",
    middlewares: [
      validateAndTransformQuery(AdminGetFeedsParams, queryConfig.listTransformQueryConfig),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/feeds",
    middlewares: [
      validateAndTransformBody(AdminCreateFeed),
      validateAndTransformQuery(AdminGetFeedParams, queryConfig.retrieveTransformQueryConfig),
    ],
  },
]
