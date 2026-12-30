import { FEED_MODULE } from "@gorgo/medusa-feed/modules/feed"
import { ModuleProvider } from "@medusajs/framework/utils"

import { RetailcrmFeedProvider } from "./service"

export default ModuleProvider(FEED_MODULE, {
  services: [RetailcrmFeedProvider],
})
