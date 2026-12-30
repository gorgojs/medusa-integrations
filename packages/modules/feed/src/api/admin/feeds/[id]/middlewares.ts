import {
  validateAndTransformBody,
  validateAndTransformQuery,
} from "@medusajs/framework"
import type { MiddlewareRoute } from "@medusajs/framework/http"

import * as queryConfig from "./query-config"
import { AdminGetFeedParams, AdminUpdateFeed } from "./validators"

export const adminFeedByIdMiddlewares: MiddlewareRoute[] = [
  {
    method: ["GET"],
    matcher: "/admin/feeds/:id",
    middlewares: [
      validateAndTransformQuery(AdminGetFeedParams, queryConfig.retrieveTransformQueryConfig),
    ],
  },
  {
    method: ["POST"],
    matcher: "/admin/feeds/:id",
    middlewares: [
      validateAndTransformBody(AdminUpdateFeed),
      validateAndTransformQuery(AdminGetFeedParams, queryConfig.retrieveTransformQueryConfig),
    ],
  },
]
