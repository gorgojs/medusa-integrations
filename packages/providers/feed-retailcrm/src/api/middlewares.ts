import { defineMiddlewares } from "@medusajs/framework/http"

import { adminRetailcrmFeedByIdMiddlewares } from "./admin/retailcrm-feeds/[id]/middlewares"
import { adminRetailcrmFeedsMiddlewares } from "./admin/retailcrm-feeds/middlewares"

export default defineMiddlewares({
  routes: [
    ...adminRetailcrmFeedsMiddlewares,
    ...adminRetailcrmFeedByIdMiddlewares,
  ],
})
