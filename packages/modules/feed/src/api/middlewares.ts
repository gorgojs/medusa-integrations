import { defineMiddlewares } from "@medusajs/framework/http"

import { adminFeedByIdMiddlewares } from "./admin/feeds/[id]/middlewares"
import { adminFeedsMiddlewares } from "./admin/feeds/middlewares"

export default defineMiddlewares({
  routes: [...adminFeedsMiddlewares, ...adminFeedByIdMiddlewares],
})
